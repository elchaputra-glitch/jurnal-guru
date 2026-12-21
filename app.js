// =====================================================================
// FILE: app.js
// Kotak Digital Pak El — Frontend Logic Lengkap
// PENTING: Tempel SUPABASE_ANON_KEY milik Bapak pada baris ke-8!
// =====================================================================

const SUPABASE_URL = "https://rvcqszgjcyvftuxuirsl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ2Y3FzemdqY3l2ZnR1eHVpcnNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NjUyMzksImV4cCI6MjExMjA0MTIzOX0.7z7VrwMd0VvBGtVG-UA4zC4yN0i7f0_4nzrC-jMRiPk";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Konfigurasi PDF.js worker
if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

// =====================================================================
// GLOBAL STATE
// =====================================================================
let currentUser = null;
let authMode = "login";
let profilData = null;
let mapelData = [];
let kaldikData = [];
let jadwalData = [];
let atpData = [];
let perangkatData = [];
let jurnalData = [];
let siswaData = [];
let absensiMap = {};
let absensiAllToday = [];
let nilaiMap = {};
let nilaiAllData = [];
let prosemSyncCache = {}; // { mapel_id: { kode_tp_upper: { jp_prosem, pertemuan_prosem, catatan } } }
let activeSyncModalMapelId = null;

// Chart.js instances
let dashBarChart = null;
let dashDoughnutChart = null;
let dashDoughnutMode = "doc"; // 'doc' | 'hadir'

// =====================================================================
// UTILITAS UMUM
// =====================================================================
function escapeHTML(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(msg, type = "success") {
  const el = document.getElementById("toast");
  if (!el) return;
  el.className = `fixed bottom-5 right-5 z-[100] max-w-sm px-4 py-3 rounded-xl shadow-xl text-white text-sm font-medium flex items-center gap-2 transition-all ${
    type === "error" ? "bg-rose-600" : type === "warning" ? "bg-amber-600" : "bg-emerald-600"
  }`;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.add("hidden"), 4000);
}

function setDefaultDates() {
  const today = new Date().toISOString().slice(0, 10);
  const jt = document.getElementById("jurnal-tanggal");
  const at = document.getElementById("absensi-tanggal");
  if (jt && !jt.value) jt.value = today;
  if (at && !at.value) at.value = today;
}

function normalizeKodeTp(kode, fallbackIdx = 0) {
  const s = String(kode || "").trim().toUpperCase();
  const m = s.match(/TP[-_\s]*0*(\d+)/i);
  if (m) return `TP-${String(Number(m[1])).padStart(2, "0")}`;
  return s || `TP-${String(fallbackIdx + 1).padStart(2, "0")}`;
}

function getLocalJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function setLocalJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (_) {}
}

function getMapelSettings(mapelId) {
  const m = mapelData.find((x) => x.id === mapelId);
  const localMap = getLocalJson("kdp_mapel_extra", {});
  const extra = localMap[mapelId] || {};
  const jpm = Number(m?.jp_per_minggu || 2);
  let jpp = Number(m?.jp_per_pertemuan || extra.jp_per_pertemuan || 0);
  if (!jpp || jpp <= 0) {
    // Deteksi cerdas dari jadwal guru bila ada
    const sched = jadwalData.filter((j) => j.mapel_id === mapelId);
    if (sched.length) {
      jpp = Math.round(sched.reduce((a, b) => a + Number(b.jumlah_jam || 0), 0) / sched.length);
    } else {
      // Fallback realistis (misal IPAS 6 JP/mg -> 3 JP/pertemuan, bukan 6!)
      jpp = jpm === 6 ? 3 : jpm >= 4 && jpm % 2 === 0 ? 2 : Math.min(jpm, 3);
    }
  }
  const mnt = Number(m?.menit_per_jp || extra.menit_per_jp || 45);
  const pola = String(m?.pola_pertemuan || extra.pola_pertemuan || "").trim();
  return { jpm, jpp: Math.max(1, jpp), mnt: Math.max(25, mnt), pola };
}

function saveMapelExtraLocal(mapelId, extra) {
  const localMap = getLocalJson("kdp_mapel_extra", {});
  localMap[mapelId] = { ...(localMap[mapelId] || {}), ...extra };
  setLocalJson("kdp_mapel_extra", localMap);
}

// Hitung pola distribusi pertemuan yang akurat (mendukung sisa & pola tidak merata)
function hitungDistribusiPertemuan(totalJp, jpPerPertemuan, menitPerJp, polaStr = "", manualPertemuan = null) {
  totalJp = Math.max(1, Number(totalJp) || 1);
  jpPerPertemuan = Math.max(1, Number(jpPerPertemuan) || 1);
  menitPerJp = Math.max(25, Number(menitPerJp) || 45);

  const polaArr = String(polaStr || "")
    .split(/[,\s;+]+/)
    .map((x) => Number(x))
    .filter((n) => n > 0 && Number.isFinite(n));

  let seq = [];
  if (polaArr.length > 0 && !manualPertemuan) {
    let sisa = totalJp;
    let i = 0;
    while (sisa > 0 && seq.length < 100) {
      const ambil = Math.min(sisa, polaArr[i % polaArr.length]);
      seq.push(ambil);
      sisa -= ambil;
      i++;
    }
  } else if (manualPertemuan && manualPertemuan > 0) {
    const n = Math.max(1, Math.round(manualPertemuan));
    const base = Math.floor(totalJp / n);
    const rem = totalJp - base * n;
    for (let i = 0; i < n; i++) {
      seq.push(i < rem ? base + 1 : base);
    }
  } else {
    let sisa = totalJp;
    while (sisa > 0 && seq.length < 100) {
      const ambil = Math.min(sisa, jpPerPertemuan);
      seq.push(ambil);
      sisa -= ambil;
    }
  }

  const totalMenit = totalJp * menitPerJp;
  const maxJp = Math.max(...seq);
  const minJp = Math.min(...seq);
  const rataJp = totalJp / seq.length;
  const rataMenit = totalMenit / seq.length;

  // Buat ringkasan teks rapi
  const freqMap = {};
  seq.forEach((v) => { freqMap[v] = (freqMap[v] || 0) + 1; });
  const parts = Object.entries(freqMap).map(
    ([jp, cnt]) => `${cnt} pertemuan @ ${jp} JP (${Number(jp) * menitPerJp} menit)`
  );
  const rincianBaris = seq
    .map((jp, idx) => `- Pertemuan ${idx + 1}: ${jp} JP (${jp * menitPerJp} menit)`)
    .join("\n");

  return {
    seq,
    jumlahPertemuan: seq.length,
    totalMenit,
    maxJp,
    minJp,
    maxMenit: maxJp * menitPerJp,
    rataJp,
    rataMenit,
    ringkasan: parts.join(" + "),
    rincianBaris,
    polaArr,
  };
}

function formatFrekuensiMinggu(jpm, jpp, polaStr = "") {
  const polaArr = String(polaStr || "")
    .split(/[,\s;+]+/)
    .map((x) => Number(x))
    .filter((n) => n > 0 && Number.isFinite(n));
  if (polaArr.length > 0) {
    return `${polaArr.length}× pertemuan/minggu (pola ${polaArr.join("+")} JP)`;
  }
  const f = jpm / Math.max(1, jpp);
  if (Math.abs(f - Math.round(f)) < 0.01) {
    return `${Math.round(f)}× pertemuan/minggu`;
  }
  return `±${f.toFixed(1)}× pertemuan/minggu`;
}

// =====================================================================
// AUTH & NAVIGASI
// =====================================================================
function switchAuthMode(mode) {
  authMode = mode;
  const tabL = document.getElementById("tab-login");
  const tabR = document.getElementById("tab-register");
  const namaField = document.getElementById("nama-field");
  const btn = document.getElementById("auth-submit-btn");
  if (mode === "login") {
    tabL.className = "py-2 text-sm font-semibold rounded-lg bg-white text-emerald-700 shadow-sm transition";
    tabR.className = "py-2 text-sm font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition";
    namaField.classList.add("hidden");
    btn.querySelector("span").textContent = "Masuk ke Aplikasi";
  } else {
    tabR.className = "py-2 text-sm font-semibold rounded-lg bg-white text-emerald-700 shadow-sm transition";
    tabL.className = "py-2 text-sm font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition";
    namaField.classList.remove("hidden");
    btn.querySelector("span").textContent = "Daftar Akun Guru";
  }
}

document.getElementById("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (SUPABASE_ANON_KEY.includes("TEMPEL_SUPABASE")) {
    return showToast("Harap isi SUPABASE_ANON_KEY Bapak di baris ke-6 file app.js!", "error");
  }
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const nama = document.getElementById("auth-nama").value.trim();
  const btn = document.getElementById("auth-submit-btn");
  btn.disabled = true;
  try {
    if (authMode === "register") {
      const { error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { nama: nama || email.split("@")[0] } },
      });
      if (error) throw error;
      showToast("Akun berhasil dibuat! Silakan masuk.");
      switchAuthMode("login");
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      currentUser = data.user;
      await initApp();
    }
  } catch (err) {
    showToast(err.message || "Gagal autentikasi.", "error");
  } finally {
    btn.disabled = false;
  }
});

async function handleLogout() {
  if (!confirm("Keluar dari Kotak Digital Pak El?")) return;
  await supabaseClient.auth.signOut();
  currentUser = null;
  document.getElementById("app-section").classList.add("hidden");
  document.getElementById("auth-section").classList.remove("hidden");
}

function toggleSidebar(open) {
  const sb = document.getElementById("sidebar");
  const ov = document.getElementById("mobile-overlay");
  if (open) {
    sb.classList.remove("-translate-x-full");
    ov.classList.remove("hidden");
  } else {
    sb.classList.add("-translate-x-full");
    ov.classList.add("hidden");
  }
}

const VIEW_META = {
  dashboard: ["Dashboard & Statistik", "Rangkuman administrasi, jadwal hari ini, dan progres kurikulum Anda"],
  mapel: ["1. Mapel & Dokumen CP", "Kelola identitas mata pelajaran, JP/minggu, JP/pertemuan, dan dokumen CP"],
  kaldik: ["2. Kaldik & Jadwal Guru", "Tautan Google Drive Kaldik dan jadwal mengajar per pertemuan"],
  rpe: ["3. Rincian Pekan Efektif (RPE)", "Perhitungan pekan efektif, JP efektif, dan estimasi pertemuan"],
  atp: ["4. ATP (Taksonomi SOLO)", "Diagram alur flowchart dan matriks 7 kolom yang bebas diedit"],
  prota: ["5. Prota & Promes", "Kondisikan JP per TP dan susun matriks mingguan Program Semester"],
  rpp: ["6. Modul Ajar / RPP", "Pembelajaran Mendalam tersinkron JP Prosem & JP tiap pertemuan"],
  lkpd: ["7. Generator LKPD", "Lembar Kerja Peserta Didik turunan langsung dari Modul Ajar / RPP"],
  asesmen: ["8. Asesmen & Kisi-kisi", "Paket soal multi-bentuk lengkap dengan kisi-kisi & KKTP"],
  jurnal: ["Jurnal Mengajar & Foto", "Catatan KBM harian terhubung ATP dengan link foto bukti Google Drive"],
  absensi: ["Absensi & Data Siswa", "Daftar peserta didik dan presensi klik cepat H/S/I/A"],
  nilai: ["Pengolahan & Analisis Nilai", "Leger nilai kelas, deteksi ketuntasan KKTP, dan analisis AI"],
  profil: ["Profil & Kop Surat Gambar", "Atur identitas sekolah, Kepala Sekolah, dan unggah kop surat gambar"],
};

function switchView(name) {
  document.querySelectorAll(".view-section").forEach((s) => s.classList.add("hidden"));
  const target = document.getElementById(`view-${name}`);
  if (target) target.classList.remove("hidden");

  document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("nav-active"));
  const nav = document.getElementById(`nav-${name}`);
  if (nav) nav.classList.add("nav-active");

  const meta = VIEW_META[name] || [name, ""];
  document.getElementById("topbar-title").textContent = meta[0];
  document.getElementById("topbar-subtitle").textContent = meta[1];

  toggleSidebar(false);

  if (name === "dashboard") renderDashboard();
  if (name === "rpe") updateRpeInfoWaktu();
  if (name === "atp") renderAtpView();
  if (name === "prota") renderProtaJpEditor();
  if (name === "rpp") { populateRppTpSelect(); recalcRppWaktu("init"); }
  if (name === "lkpd") onLkpdMapelChange();
  if (name === "asesmen") onAsesmenMapelChange();
  if (name === "jurnal") renderJurnalTable();
  if (name === "absensi") renderAbsensiTable();
  if (name === "nilai") renderNilaiTable();

  if (window.lucide) window.lucide.createIcons();
}

// =====================================================================
// INISIALISASI & LOAD SEMUA DATA
// =====================================================================
async function initApp() {
  document.getElementById("auth-section").classList.add("hidden");
  document.getElementById("app-section").classList.remove("hidden");
  const displayName = currentUser.user_metadata?.nama || currentUser.email?.split("@")[0] || "Guru";
  document.getElementById("sidebar-user-name").textContent = displayName;
  document.getElementById("dash-greeting").textContent = `Selamat datang, ${displayName}!`;
  setDefaultDates();
  prosemSyncCache = getLocalJson("kdp_prosem_sync", {});
  await refreshAllData();
  switchView("dashboard");
}

async function refreshAllData() {
  try {
    await Promise.all([
      fetchProfil(),
      fetchMapel(),
      fetchKaldik(),
      fetchJadwal(),
      fetchAtp(),
      fetchPerangkat(),
      fetchJurnal(),
      fetchSiswa(),
      fetchAbsensi(),
      fetchAllNilaiForDash(),
    ]);
    syncAllProsemCacheFromPerangkat();
    populateAllMapelDropdowns();
    populateJurnalTpDropdown();
    updateProgressBadges();
    renderJadwalTable();
    renderRpeHistory();
    renderProtaHistory();
    renderRppHistory();
    renderLkpdHistory();
    renderAsesmenHistory();
    renderDashboard();
    if (window.lucide) window.lucide.createIcons();
  } catch (err) {
    console.error(err);
    showToast("Sebagian data gagal dimuat: " + (err.message || err), "warning");
  }
}

async function fetchProfil() {
  const { data } = await supabaseClient.from("profil_sekolah").select("*").eq("user_id", currentUser.id).maybeSingle();
  profilData = data || null;
  if (profilData) {
    document.getElementById("sidebar-school-name").textContent = profilData.nama_sekolah || "Sekolah belum diisi";
    document.getElementById("profil-nama-sekolah").value = profilData.nama_sekolah || "";
    document.getElementById("profil-alamat").value = profilData.alamat_sekolah || "";
    document.getElementById("profil-nip-guru").value = profilData.nip_guru || "";
    document.getElementById("profil-nama-kepsek").value = profilData.nama_kepsek || "";
    document.getElementById("profil-nip-kepsek").value = profilData.nip_kepsek || "";
    document.getElementById("profil-kop-base64").value = profilData.kop_gambar || "";
    renderKopPreview(profilData.kop_gambar || "");
  }
}

async function fetchMapel() {
  const { data, error } = await supabaseClient.from("mata_pelajaran").select("*").order("created_at", { ascending: true });
  if (error) { console.warn("mata_pelajaran:", error.message); return; }
  mapelData = data || [];
  renderMapelList();
}

async function fetchKaldik() {
  const { data, error } = await supabaseClient.from("dokumen_kaldik").select("*").order("created_at", { ascending: false });
  if (error) { console.warn("dokumen_kaldik:", error.message); return; }
  kaldikData = data || [];
  renderKaldikList();
}

async function fetchJadwal() {
  const { data, error } = await supabaseClient.from("jadwal_guru").select("*").order("created_at", { ascending: true });
  if (error) { console.warn("jadwal_guru:", error.message); return; }
  jadwalData = data || [];
}

async function fetchAtp() {
  const { data, error } = await supabaseClient.from("atp_tp").select("*").order("urutan", { ascending: true }).order("created_at", { ascending: true });
  if (error) { console.warn("atp_tp:", error.message); return; }
  atpData = data || [];
}

async function fetchPerangkat() {
  const { data, error } = await supabaseClient.from("dokumen_perangkat").select("*").order("created_at", { ascending: false });
  if (error) { console.warn("dokumen_perangkat:", error.message); return; }
  perangkatData = data || [];
}

async function fetchJurnal() {
  const { data, error } = await supabaseClient.from("jurnal_mengajar").select("*").order("tanggal", { ascending: false });
  if (error) { console.warn("jurnal_mengajar:", error.message); return; }
  jurnalData = data || [];
}

async function fetchSiswa() {
  const { data, error } = await supabaseClient.from("data_siswa").select("*").order("kelas").order("nama_siswa");
  if (error) { console.warn("data_siswa:", error.message); return; }
  siswaData = data || [];
  const kelasUnik = [...new Set(siswaData.map((s) => s.kelas))];
  const opt = `<option value="">Semua Kelas</option>` + kelasUnik.map((k) => `<option value="${escapeHTML(k)}">${escapeHTML(k)}</option>`).join("");
  document.getElementById("absensi-filter-kelas").innerHTML = opt;
  document.getElementById("nilai-filter-kelas").innerHTML = opt;
}

async function fetchAbsensi() {
  const tgl = document.getElementById("absensi-tanggal").value || new Date().toISOString().slice(0, 10);
  const { data } = await supabaseClient.from("absensi_siswa").select("*").eq("tanggal", tgl);
  absensiAllToday = data || [];
  absensiMap = {};
  absensiAllToday.forEach((r) => { absensiMap[r.siswa_id] = r.status; });
  renderAbsensiTable();
}

async function fetchAllNilaiForDash() {
  const { data } = await supabaseClient.from("nilai_siswa").select("*");
  nilaiAllData = data || [];
  const mapel = document.getElementById("nilai-mapel").value.trim();
  nilaiMap = {};
  nilaiAllData.filter((r) => !mapel || r.mata_pelajaran === mapel).forEach((r) => {
    nilaiMap[r.siswa_id] = r;
  });
}

// =====================================================================
// PROSEM <-> RPP SYNC ENGINE (KOMENTAR JSON + PARSER HTML + LOCALSTORAGE)
// =====================================================================
function extractEmbeddedProsemJson(html) {
  const m = String(html || "").match(/<!--\s*PROSEM_SYNC_JSON:([\s\S]*?)-->/);
  if (!m) return null;
  try {
    const parsed = JSON.parse(m[1].trim());
    return Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

function stripEmbeddedProsemJson(html) {
  return String(html || "").replace(/<!--\s*PROSEM_SYNC_JSON:[\s\S]*?-->/g, "").trim();
}

function embedProsemJson(html, mapArray) {
  const clean = stripEmbeddedProsemJson(html);
  const safeJson = JSON.stringify(mapArray).replace(/-->/g, "");
  return `${clean}\n<!-- PROSEM_SYNC_JSON:${safeJson} -->`;
}

// Parse tabel HTML Prosem lama (tanpa komentar JSON) secara cerdas
function parseProsemJPFromHtml(html) {
  const result = {};
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(stripEmbeddedProsemJson(html), "text/html");
    const tables = Array.from(doc.querySelectorAll("table"));

    tables.forEach((tbl) => {
      const rows = Array.from(tbl.querySelectorAll("tr"));
      if (rows.length < 2) return;

      // Cari index kolom JP dari header
      let jpColIdx = -1;
      let isPromesTable = false;
      rows.slice(0, 3).forEach((r) => {
        const cells = Array.from(r.querySelectorAll("th,td"));
        cells.forEach((c, idx) => {
          const txt = c.textContent.trim().toLowerCase();
          if (txt.includes("alokasi") || txt === "jp" || txt.includes("jml jp") || txt.includes("jumlah jp")) {
            jpColIdx = idx;
          }
          if (txt === "m1" || txt === "m2" || txt.includes("juli") || txt.includes("januari")) {
            isPromesTable = true;
          }
        });
      });

      rows.forEach((r) => {
        const rowTxt = r.textContent || "";
        const mKode = rowTxt.match(/TP[-_\s]*0*(\d+)/i);
        if (!mKode) return;
        const kode = `TP-${String(Number(mKode[1])).padStart(2, "0")}`;
        const cells = Array.from(r.querySelectorAll("td,th")).map((c) => c.textContent.trim());

        let foundJp = null;
        if (jpColIdx >= 0 && cells[jpColIdx]) {
          const jm = cells[jpColIdx].match(/(\d+(?:\.\d+)?)/);
          if (jm) foundJp = Math.round(Number(jm[1]));
        }

        // Jika tabel Promes (banyak kolom M1..M5), jumlahkan isi angka minggu jika ada pola "3", "3+3", dll.
        let sumWeeks = 0;
        let activeCells = 0;
        if (isPromesTable) {
          cells.forEach((c, idx) => {
            if (idx <= Math.max(jpColIdx, 2)) return;
            const clean = c.replace(/\s/g, "");
            if (/^\d+(\+\d+)*$/.test(clean)) {
              const vals = clean.split("+").map(Number);
              const s = vals.reduce((a, b) => a + b, 0);
              if (s > 0 && s <= 24) {
                sumWeeks += s;
                activeCells += vals.length;
              }
            }
          });
        }

        if (sumWeeks > 0) {
          // Prioritaskan hasil penjumlahan sel minggu di Promes!
          result[kode] = {
            jp_prosem: sumWeeks,
            pertemuan_prosem: activeCells > 0 ? activeCells : null,
            source: "Tabel Promes HTML",
          };
        } else if (foundJp && foundJp > 0 && !result[kode]) {
          result[kode] = {
            jp_prosem: foundJp,
            pertemuan_prosem: null,
            source: "Tabel Prota HTML",
          };
        }
      });
    });
  } catch (err) {
    console.warn("parseProsemJPFromHtml error:", err);
  }
  return result;
}

function syncAllProsemCacheFromPerangkat() {
  const fresh = { ...getLocalJson("kdp_prosem_sync", {}) };
  // Urutkan dokumen terlama ke terbaru supaya yang terbaru menimpa yang lama
  const protaDocs = [...perangkatData]
    .filter((d) => d.jenis_dokumen === "PROTA_PROMES" && d.mapel_id)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

  protaDocs.forEach((doc) => {
    const mid = doc.mapel_id;
    const embedded = extractEmbeddedProsemJson(doc.konten_html);
    if (!fresh[mid]) fresh[mid] = {};
    if (embedded && embedded.length) {
      embedded.forEach((it, idx) => {
        const kode = normalizeKodeTp(it.kode_tp, idx);
        if (Number(it.jp_prosem) > 0) {
          fresh[mid][kode] = {
            jp_prosem: Number(it.jp_prosem),
            pertemuan_prosem: Number(it.pertemuan_prosem) || null,
            catatan: it.catatan || "Tersinkron dari Prosem tersimpan",
            source: "Prosem tersimpan",
          };
        }
      });
    } else {
      // Fallback: parse tabel HTML Prosem
      const parsed = parseProsemJPFromHtml(doc.konten_html);
      Object.entries(parsed).forEach(([kode, obj]) => {
        if (!fresh[mid][kode] && obj.jp_prosem > 0) {
          fresh[mid][kode] = obj;
        }
      });
    }
  });
  prosemSyncCache = fresh;
  setLocalJson("kdp_prosem_sync", prosemSyncCache);
}

// Ambil JP efektif suatu TP (prioritas: atp_tp.jp_prosem -> prosemSyncCache -> atp_tp.alokasi_jp)
function getEffectiveTpJp(tp) {
  const kode = normalizeKodeTp(tp.kode_tp, 0);
  const fromCol = Number(tp.jp_prosem);
  if (fromCol > 0) {
    return {
      jp: fromCol,
      source: "Prosem (Database)",
      isSynced: true,
      atpJp: Number(tp.alokasi_jp) || fromCol,
      pertemuanProsem: Number(tp.pertemuan_prosem) || null,
    };
  }
  const cacheEntry = prosemSyncCache[tp.mapel_id]?.[kode];
  if (cacheEntry && Number(cacheEntry.jp_prosem) > 0) {
    return {
      jp: Number(cacheEntry.jp_prosem),
      source: cacheEntry.source || "Prosem",
      isSynced: true,
      atpJp: Number(tp.alokasi_jp) || Number(cacheEntry.jp_prosem),
      pertemuanProsem: Number(cacheEntry.pertemuan_prosem) || null,
    };
  }
  const atpJp = Number(tp.alokasi_jp) || 6;
  return {
    jp: atpJp,
    source: "ATP (Belum dikondisikan di Prosem)",
    isSynced: false,
    atpJp,
    pertemuanProsem: null,
  };
}

// Simpan mapel JP Prosem ke cache, komentar dokumen PROTA_PROMES terbaru, dan kolom atp_tp jika tersedia
async function persistProsemSyncMap(mapelId, items) {
  if (!prosemSyncCache[mapelId]) prosemSyncCache[mapelId] = {};
  const mapList = [];
  let dbColOk = true;

  for (const it of items) {
    const kode = normalizeKodeTp(it.kode_tp);
    const jpVal = Number(it.jp_prosem) || 0;
    const pertVal = Number(it.pertemuan_prosem) || null;
    if (jpVal > 0) {
      prosemSyncCache[mapelId][kode] = {
        jp_prosem: jpVal,
        pertemuan_prosem: pertVal,
        catatan: it.catatan || "Dikondisikan Guru",
        source: "Prosem (Tersinkron)",
      };
      mapList.push({
        kode_tp: kode,
        semester: it.semester || "Ganjil",
        jp_prosem: jpVal,
        pertemuan_prosem: pertVal,
        catatan: it.catatan || "Dikondisikan Guru",
      });
    }
    if (it.id && dbColOk) {
      const { error } = await supabaseClient
        .from("atp_tp")
        .update({ jp_prosem: jpVal > 0 ? jpVal : null, pertemuan_prosem: pertVal })
        .eq("id", it.id);
      if (error && /column.*does not exist/i.test(error.message)) {
        dbColOk = false;
      } else if (!error) {
        const idx = atpData.findIndex((t) => t.id === it.id);
        if (idx >= 0) {
          atpData[idx].jp_prosem = jpVal > 0 ? jpVal : null;
          atpData[idx].pertemuan_prosem = pertVal;
        }
      }
    }
  }
  setLocalJson("kdp_prosem_sync", prosemSyncCache);

  // Sisipkan juga ke dokumen PROTA_PROMES terbaru agar tersinkron lintas perangkat!
  const latestProta = perangkatData.find((d) => d.jenis_dokumen === "PROTA_PROMES" && d.mapel_id === mapelId);
  if (latestProta && mapList.length) {
    const updatedHtml = embedProsemJson(latestProta.konten_html, mapList);
    const { error } = await supabaseClient
      .from("dokumen_perangkat")
      .update({ konten_html: updatedHtml })
      .eq("id", latestProta.id);
    if (!error) latestProta.konten_html = updatedHtml;
  }
}

// =====================================================================
// POPULATE DROPDOWNS & PROGRES 1-8
// =====================================================================
function populateAllMapelDropdowns() {
  const opts = mapelData.length
    ? mapelData
        .map((m) => {
          const st = getMapelSettings(m.id);
          return `<option value="${m.id}">${escapeHTML(m.nama_mapel)} (${escapeHTML(m.fase)} • ${escapeHTML(m.kelas)} • ${st.jpm} JP/mg, ${st.jpp} JP/pert)</option>`;
        })
        .join("")
    : `<option value="">-- Belum ada mapel (isi Submenu 1) --</option>`;

  ["jadwal-mapel-id", "rpe-mapel-id", "atp-mapel-id", "prota-mapel-id", "rpp-mapel-id", "lkpd-mapel-id", "asesmen-mapel-id"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const prev = el.value;
    el.innerHTML = opts;
    if (prev && mapelData.some((m) => m.id === prev)) el.value = prev;
  });

  // Dashboard filter
  const dashSel = document.getElementById("dash-filter-mapel");
  if (dashSel) {
    const prev = dashSel.value;
    dashSel.innerHTML =
      `<option value="" class="text-slate-800">Semua Mata Pelajaran</option>` +
      mapelData.map((m) => `<option value="${m.id}" class="text-slate-800">${escapeHTML(m.nama_mapel)} (${escapeHTML(m.kelas)})</option>`).join("");
    if (prev && mapelData.some((m) => m.id === prev)) dashSel.value = prev;
  }

  populateRppTpSelect();
}

function getPipelineStepsStatus(filterMapelId = "") {
  const hasDoc = (jenis) =>
    perangkatData.some((d) => d.jenis_dokumen === jenis && (!filterMapelId || d.mapel_id === filterMapelId));
  const hasAtp = atpData.some((t) => !filterMapelId || t.mapel_id === filterMapelId);
  const hasMapel = filterMapelId ? mapelData.some((m) => m.id === filterMapelId) : mapelData.length > 0;
  const hasKaldikJadwal = kaldikData.length > 0 || jadwalData.some((j) => !filterMapelId || j.mapel_id === filterMapelId);

  return [
    { step: 1, key: "mapel", label: "Mapel & CP", done: hasMapel },
    { step: 2, key: "kaldik", label: "Kaldik & Jadwal", done: hasKaldikJadwal },
    { step: 3, key: "rpe", label: "RPE", done: hasDoc("RPE") },
    { step: 4, key: "atp", label: "ATP", done: hasAtp },
    { step: 5, key: "prota", label: "Prota & Promes", done: hasDoc("PROTA_PROMES") },
    { step: 6, key: "rpp", label: "RPP / Modul Ajar", done: hasDoc("RPP") },
    { step: 7, key: "lkpd", label: "LKPD", done: hasDoc("LKPD") },
    { step: 8, key: "asesmen", label: "Asesmen", done: hasDoc("ASESMEN") },
  ];
}

function updateProgressBadges() {
  const steps = getPipelineStepsStatus("");
  const doneCount = steps.filter((s) => s.done).length;
  const pct = Math.round((doneCount / 8) * 100);

  document.getElementById("sidebar-progress-text").textContent = `${doneCount} / 8`;
  document.getElementById("sidebar-progress-bar").style.width = `${pct}%`;
  const topBadge = document.getElementById("topbar-progress-badge");
  if (topBadge) topBadge.querySelector("span").textContent = `${doneCount} / 8 (${pct}%)`;

  steps.forEach((s) => {
    const b = document.getElementById(`badge-step-${s.step}`);
    if (!b) return;
    if (s.done) {
      b.className = "w-4 h-4 rounded bg-emerald-600 text-white flex items-center justify-center text-[10px] font-bold";
      b.textContent = "✓";
    } else {
      b.className = "w-4 h-4 rounded border border-slate-300 flex items-center justify-center text-[10px]";
      b.textContent = "";
    }
  });
}

// =====================================================================
// VIEW 0: DASHBOARD & STATISTIK + CHART.JS
// =====================================================================
function setDashDoughnutMode(mode) {
  dashDoughnutMode = mode;
  const bd = document.getElementById("btn-chart-mode-doc");
  const bh = document.getElementById("btn-chart-mode-hadir");
  if (mode === "doc") {
    bd.className = "px-2 py-1 rounded-md bg-white text-emerald-700 shadow-sm";
    bh.className = "px-2 py-1 rounded-md text-slate-600";
    document.getElementById("chart-distribusi-title").textContent = "Komposisi Dokumen AI";
  } else {
    bh.className = "px-2 py-1 rounded-md bg-white text-emerald-700 shadow-sm";
    bd.className = "px-2 py-1 rounded-md text-slate-600";
    document.getElementById("chart-distribusi-title").textContent = "Status Kehadiran Hari Ini";
  }
  renderDashboardCharts();
}

function renderDashboard() {
  const filterMapelId = document.getElementById("dash-filter-mapel")?.value || "";
  const now = new Date();
  const hariList = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const bulanList = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const namaHari = hariList[now.getDay()];
  document.getElementById("dash-date-now").textContent = `${namaHari}, ${now.getDate()} ${bulanList[now.getMonth()]} ${now.getFullYear()}`;
  document.getElementById("dash-hari-ini-label").textContent = `Jadwal hari ${namaHari}`;

  const fMapel = filterMapelId ? mapelData.filter((m) => m.id === filterMapelId) : mapelData;
  const fAtp = filterMapelId ? atpData.filter((t) => t.mapel_id === filterMapelId) : atpData;
  const fPerangkat = filterMapelId ? perangkatData.filter((d) => d.mapel_id === filterMapelId) : perangkatData;
  const fJadwal = filterMapelId ? jadwalData.filter((j) => j.mapel_id === filterMapelId) : jadwalData;
  const selectedMapelObj = filterMapelId ? mapelData.find((m) => m.id === filterMapelId) : null;
  const fJurnal = selectedMapelObj
    ? jurnalData.filter((j) => j.mapel_id === filterMapelId || (j.mata_pelajaran || "").toLowerCase() === selectedMapelObj.nama_mapel.toLowerCase())
    : jurnalData;

  // KPI 1: Mapel & JP
  const totalJpMg = fMapel.reduce((s, m) => s + Number(m.jp_per_minggu || 0), 0);
  const totalPertMg = fMapel.reduce((s, m) => {
    const st = getMapelSettings(m.id);
    return s + Math.max(1, Math.round(st.jpm / st.jpp));
  }, 0);
  document.getElementById("dash-kpi-mapel").textContent = `${fMapel.length} Mapel`;
  document.getElementById("dash-kpi-jp-sub").textContent = `${totalJpMg} JP/minggu • ${totalPertMg}× pert/mg`;

  // KPI 2: Progress 1-8
  const steps = getPipelineStepsStatus(filterMapelId);
  const doneCount = steps.filter((s) => s.done).length;
  const pct = Math.round((doneCount / 8) * 100);
  document.getElementById("dash-kpi-progress").textContent = `${doneCount} / 8`;
  document.getElementById("dash-kpi-progress-sub").textContent = `${pct}% alur perencanaan selesai`;
  document.getElementById("dash-kpi-progress-bar").style.width = `${pct}%`;

  // KPI 3: Jurnal
  const ym = now.toISOString().slice(0, 7);
  const jurnalBulanIni = fJurnal.filter((j) => (j.tanggal || "").startsWith(ym)).length;
  document.getElementById("dash-kpi-jurnal").textContent = `${fJurnal.length} Entri`;
  document.getElementById("dash-kpi-jurnal-sub").textContent = `Bulan ini: ${jurnalBulanIni} entri`;

  // KPI 4: Kehadiran & Siswa
  const kelasUnik = [...new Set(siswaData.map((s) => s.kelas))];
  const hadirCount = absensiAllToday.filter((a) => a.status === "Hadir").length;
  const totalAbsen = absensiAllToday.length;
  document.getElementById("dash-kpi-hadir").textContent = totalAbsen ? `${Math.round((hadirCount / totalAbsen) * 100)}%` : "-";
  document.getElementById("dash-kpi-siswa-sub").textContent = `${siswaData.length} siswa • ${kelasUnik.length} kelas`;

  // Summary 1: TP & JP
  let ganjilJp = 0, genapJp = 0, syncedCount = 0;
  fAtp.forEach((t) => {
    const eff = getEffectiveTpJp(t);
    if (eff.isSynced) syncedCount++;
    if ((t.semester || "Ganjil").toLowerCase().includes("genap")) genapJp += eff.jp;
    else ganjilJp += eff.jp;
  });
  document.getElementById("dash-sum-tp").textContent = `${fAtp.length} TP Terpetakan`;
  document.getElementById("dash-sum-jp-ganjil").textContent = `${ganjilJp} JP`;
  document.getElementById("dash-sum-jp-genap").textContent = `${genapJp} JP`;
  document.getElementById("dash-sum-synced").textContent = `${syncedCount} / ${fAtp.length} TP tersinkron JP Prosem`;

  // Summary 2: Arsip Dokumen AI
  const countDoc = (j) => fPerangkat.filter((d) => d.jenis_dokumen === j).length;
  document.getElementById("dash-doc-rpe").textContent = countDoc("RPE");
  document.getElementById("dash-doc-prota").textContent = countDoc("PROTA_PROMES");
  document.getElementById("dash-doc-rpp").textContent = countDoc("RPP");
  document.getElementById("dash-doc-lkpd").textContent = countDoc("LKPD");
  document.getElementById("dash-doc-asesmen").textContent = countDoc("ASESMEN");

  // Summary 3: Nilai Siswa
  const kktp = Number(document.getElementById("nilai-kktp")?.value || 75);
  const fNilai = selectedMapelObj
    ? nilaiAllData.filter((n) => (n.mata_pelajaran || "").toLowerCase() === selectedMapelObj.nama_mapel.toLowerCase())
    : nilaiAllData;
  if (fNilai.length) {
    const avgs = fNilai.map((n) => (Number(n.nilai_tugas) + Number(n.nilai_uh) + Number(n.nilai_sts) + Number(n.nilai_sas)) / 4);
    const mean = avgs.reduce((a, b) => a + b, 0) / avgs.length;
    const tuntas = avgs.filter((a) => a >= kktp).length;
    const remedial = avgs.filter((a) => a > 0 && a < kktp).length;
    document.getElementById("dash-nilai-avg").textContent = `Rata-rata ${mean.toFixed(1)}`;
    document.getElementById("dash-nilai-tuntas").textContent = `${tuntas} siswa`;
    document.getElementById("dash-nilai-remedial").textContent = `${remedial} siswa`;
  } else {
    document.getElementById("dash-nilai-avg").textContent = "Belum ada nilai";
    document.getElementById("dash-nilai-tuntas").textContent = "0 siswa";
    document.getElementById("dash-nilai-remedial").textContent = "0 siswa";
  }

  // Jadwal Hari Ini
  const todaySched = fJadwal.filter((j) => (j.hari || "").toLowerCase() === namaHari.toLowerCase());
  const todayJp = todaySched.reduce((a, b) => a + Number(b.jumlah_jam || 0), 0);
  document.getElementById("dash-jadwal-ringkas").textContent = `${todayJp} JP Hari Ini`;
  const jBox = document.getElementById("dash-jadwal-hari-ini");
  if (!todaySched.length) {
    jBox.innerHTML = `<div class="text-center py-6 text-xs text-slate-400">Tidak ada jadwal mengajar pada hari ${namaHari}.<br>Total jadwal minggu ini: ${fJadwal.reduce((a, b) => a + Number(b.jumlah_jam || 0), 0)} JP.</div>`;
  } else {
    jBox.innerHTML = todaySched
      .map(
        (j) => `
      <div class="flex items-center justify-between p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
        <div>
          <p class="text-xs font-bold text-slate-900">${escapeHTML(j.nama_mapel)}</p>
          <p class="text-[11px] text-slate-600">Kelas ${escapeHTML(j.kelas)} • Jam ke-${escapeHTML(j.jam_ke)}</p>
        </div>
        <span class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold">${j.jumlah_jam} JP</span>
      </div>`
      )
      .join("");
  }

  // Peta Progres Kurikulum 1-8
  document.getElementById("dash-pipeline-grid").innerHTML = steps
    .map(
      (s) => `
    <button onclick="switchView('${s.key}')" class="p-3 rounded-xl border text-left transition hover:shadow-sm ${
      s.done ? "bg-emerald-50/70 border-emerald-300 text-emerald-900" : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
    }">
      <div class="flex items-center justify-between mb-1">
        <span class="text-[10px] font-bold uppercase opacity-70">Tahap ${s.step}</span>
        <span class="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
          s.done ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-500"
        }">${s.done ? "✓" : "•"}</span>
      </div>
      <p class="text-xs font-bold leading-snug">${s.label}</p>
    </button>`
    )
    .join("");

  // 5 Jurnal Terbaru
  const recBody = document.getElementById("dash-recent-jurnal-tbody");
  const recent = fJurnal.slice(0, 5);
  if (!recent.length) {
    recBody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-400">Belum ada catatan jurnal mengajar.</td></tr>`;
  } else {
    recBody.innerHTML = recent
      .map(
        (j) => `
      <tr class="hover:bg-slate-50">
        <td class="py-2.5 px-3 font-medium whitespace-nowrap">${escapeHTML(j.tanggal)}</td>
        <td class="py-2.5 px-3">${escapeHTML(j.jam_ke)}</td>
        <td class="py-2.5 px-3 font-semibold text-emerald-700">${escapeHTML(j.kelas)}</td>
        <td class="py-2.5 px-3">${escapeHTML(j.mata_pelajaran)}</td>
        <td class="py-2.5 px-3 max-w-xs truncate">${escapeHTML(j.materi)}</td>
        <td class="py-2.5 px-3 text-slate-600">${escapeHTML(j.kehadiran)}</td>
      </tr>`
      )
      .join("");
  }

  renderDashboardCharts();
}

function renderDashboardCharts() {
  if (typeof Chart === "undefined") return;
  const filterMapelId = document.getElementById("dash-filter-mapel")?.value || "";
  const fMapel = filterMapelId ? mapelData.filter((m) => m.id === filterMapelId) : mapelData;

  // Chart 1: Bar Chart JP ATP vs JP Prosem
  const barCtx = document.getElementById("chart-jp-mapel");
  if (barCtx) {
    if (dashBarChart) dashBarChart.destroy();
    const labels = fMapel.length
      ? fMapel.map((m) => (m.nama_mapel.length > 18 ? m.nama_mapel.slice(0, 18) + "…" : m.nama_mapel))
      : ["Belum ada mapel"];
    const jpAtpArr = fMapel.length
      ? fMapel.map((m) => atpData.filter((t) => t.mapel_id === m.id).reduce((s, t) => s + Number(t.alokasi_jp || 0), 0))
      : [0];
    const jpProsemArr = fMapel.length
      ? fMapel.map((m) => atpData.filter((t) => t.mapel_id === m.id).reduce((s, t) => s + getEffectiveTpJp(t).jp, 0))
      : [0];

    dashBarChart = new Chart(barCtx, {
      type: "bar",
      data: {
        labels,
        datasets: [
          { label: "Total JP ATP", data: jpAtpArr, backgroundColor: "#94a3b8", borderRadius: 6 },
          { label: "Total JP Prosem (Acuan RPP)", data: jpProsemArr, backgroundColor: "#059669", borderRadius: 6 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });
  }

  // Chart 2: Doughnut Chart Dokumen AI atau Kehadiran
  const dCtx = document.getElementById("chart-distribusi");
  if (dCtx) {
    if (dashDoughnutChart) dashDoughnutChart.destroy();
    const fPerangkat = filterMapelId ? perangkatData.filter((d) => d.mapel_id === filterMapelId) : perangkatData;

    if (dashDoughnutMode === "doc") {
      const c = (j) => fPerangkat.filter((d) => d.jenis_dokumen === j).length;
      const vals = [c("RPE"), c("PROTA_PROMES"), c("RPP"), c("LKPD"), c("ASESMEN")];
      const hasVal = vals.some((v) => v > 0);
      dashDoughnutChart = new Chart(dCtx, {
        type: "doughnut",
        data: {
          labels: hasVal ? ["RPE", "Prota/Promes", "RPP", "LKPD", "Asesmen"] : ["Belum ada dokumen"],
          datasets: [
            {
              data: hasVal ? vals : [1],
              backgroundColor: hasVal ? ["#10b981", "#3b82f6", "#6366f1", "#f59e0b", "#f43f5e"] : ["#e2e8f0"],
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: "62%",
          plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        },
      });
    } else {
      const cnt = (st) => absensiAllToday.filter((a) => a.status === st).length;
      const vals = [cnt("Hadir"), cnt("Sakit"), cnt("Izin"), cnt("Alpa")];
      const hasVal = vals.some((v) => v > 0);
      dashDoughnutChart = new Chart(dCtx, {
        type: "doughnut",
        data: {
          labels: hasVal ? ["Hadir", "Sakit", "Izin", "Alpa"] : ["Belum diabsen hari ini"],
          datasets: [
            {
              data: hasVal ? vals : [1],
              backgroundColor: hasVal ? ["#10b981", "#f59e0b", "#3b82f6", "#ef4444"] : ["#e2e8f0"],
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: "62%",
          plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        },
      });
    }
  }
}

// =====================================================================
// FILE TEXT EXTRACTOR (PDF / DOCX / TXT)
// =====================================================================
async function handleFileUploadToText(input, targetTextareaId, targetFileNameId = null) {
  const file = input.files?.[0];
  if (!file) return;
  if (targetFileNameId) document.getElementById(targetFileNameId).value = file.name;
  const target = document.getElementById(targetTextareaId);
  target.value = "Membaca isi dokumen...";
  try {
    const ext = file.name.split(".").pop().toLowerCase();
    let text = "";
    if (ext === "txt") {
      text = await file.text();
    } else if (ext === "docx" && window.mammoth) {
      const buf = await file.arrayBuffer();
      const res = await window.mammoth.extractRawText({ arrayBuffer: buf });
      text = res.value;
    } else if (ext === "pdf" && window.pdfjsLib) {
      const buf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        text += content.items.map((it) => it.str).join(" ") + "\n";
      }
    } else {
      throw new Error("Format tidak didukung. Gunakan PDF, DOCX, atau TXT.");
    }
    target.value = text.trim();
    showToast(`Berhasil membaca file: ${file.name}`);
  } catch (err) {
    target.value = "";
    showToast(err.message || "Gagal membaca file.", "error");
  }
}

// =====================================================================
// SUBMENU 1: MAPEL & DOKUMEN CP
// =====================================================================
function updateMapelJpPreview() {
  const jpm = Number(document.getElementById("mapel-jp-minggu").value) || 2;
  const jpp = Number(document.getElementById("mapel-jp-pertemuan").value) || 2;
  const mnt = Number(document.getElementById("mapel-menit-jp").value) || 45;
  const pola = document.getElementById("mapel-pola-pertemuan").value.trim();
  const frek = formatFrekuensiMinggu(jpm, jpp, pola);
  const el = document.getElementById("mapel-jp-preview");
  el.textContent = `${jpm} JP/minggu • ${jpp} JP/pertemuan = ${frek} @ ${jpp * mnt} menit/pertemuan (${mnt} mnt/JP)`;
}

function openMapelModal(id = null) {
  document.getElementById("mapel-form").reset();
  document.getElementById("mapel-id").value = "";
  if (id) {
    const m = mapelData.find((x) => x.id === id);
    if (!m) return;
    const st = getMapelSettings(m.id);
    document.getElementById("modal-mapel-title").textContent = "Edit Mata Pelajaran";
    document.getElementById("mapel-id").value = m.id;
    document.getElementById("mapel-nama").value = m.nama_mapel;
    document.getElementById("mapel-fase").value = m.fase;
    document.getElementById("mapel-kelas").value = m.kelas;
    document.getElementById("mapel-ta").value = m.tahun_ajaran || "2026/2027";
    document.getElementById("mapel-jp-minggu").value = st.jpm;
    document.getElementById("mapel-jp-pertemuan").value = st.jpp;
    document.getElementById("mapel-menit-jp").value = st.mnt;
    document.getElementById("mapel-pola-pertemuan").value = st.pola;
    document.getElementById("mapel-nama-file").value = m.nama_file_cp || "";
    document.getElementById("mapel-isi-cp").value = m.isi_cp || "";
  } else {
    document.getElementById("modal-mapel-title").textContent = "Tambah Mata Pelajaran";
    document.getElementById("mapel-ta").value = "2026/2027";
    document.getElementById("mapel-jp-minggu").value = 6;
    document.getElementById("mapel-jp-pertemuan").value = 3;
    document.getElementById("mapel-menit-jp").value = 45;
  }
  updateMapelJpPreview();
  document.getElementById("modal-mapel").classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
}

function closeMapelModal() {
  document.getElementById("modal-mapel").classList.add("hidden");
}

document.getElementById("mapel-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("mapel-id").value;
  const jpm = Number(document.getElementById("mapel-jp-minggu").value) || 2;
  const jpp = Number(document.getElementById("mapel-jp-pertemuan").value) || 2;
  const mnt = Number(document.getElementById("mapel-menit-jp").value) || 45;
  const pola = document.getElementById("mapel-pola-pertemuan").value.trim();

  const basePayload = {
    user_id: currentUser.id,
    nama_mapel: document.getElementById("mapel-nama").value.trim(),
    fase: document.getElementById("mapel-fase").value,
    kelas: document.getElementById("mapel-kelas").value.trim(),
    tahun_ajaran: document.getElementById("mapel-ta").value.trim(),
    jp_per_minggu: jpm,
    nama_file_cp: document.getElementById("mapel-nama-file").value || null,
    isi_cp: document.getElementById("mapel-isi-cp").value.trim(),
  };
  const fullPayload = { ...basePayload, jp_per_pertemuan: jpp, menit_per_jp: mnt, pola_pertemuan: pola || null };

  let res;
  if (id) {
    res = await supabaseClient.from("mata_pelajaran").update(fullPayload).eq("id", id).select();
    if (res.error && /column.*does not exist/i.test(res.error.message)) {
      res = await supabaseClient.from("mata_pelajaran").update(basePayload).eq("id", id).select();
      if (!res.error) showToast("Tersimpan (jalankan SQL update agar JP/pertemuan ikut tersimpan ke cloud).", "warning");
    }
  } else {
    res = await supabaseClient.from("mata_pelajaran").insert([fullPayload]).select();
    if (res.error && /column.*does not exist/i.test(res.error.message)) {
      res = await supabaseClient.from("mata_pelajaran").insert([basePayload]).select();
      if (!res.error) showToast("Tersimpan (jalankan SQL update agar JP/pertemuan ikut tersimpan ke cloud).", "warning");
    }
  }
  if (res.error) return showToast(res.error.message, "error");
  const savedId = res.data?.[0]?.id || id;
  if (savedId) saveMapelExtraLocal(savedId, { jp_per_pertemuan: jpp, menit_per_jp: mnt, pola_pertemuan: pola });
  closeMapelModal();
  showToast("Mata pelajaran & CP berhasil disimpan!");
  await fetchMapel();
  populateAllMapelDropdowns();
  updateProgressBadges();
  renderDashboard();
});

async function deleteMapel(id) {
  if (!confirm("Hapus mata pelajaran ini beserta ATP/dokumen terkaitnya?")) return;
  const { error } = await supabaseClient.from("mata_pelajaran").delete().eq("id", id);
  if (error) return showToast(error.message, "error");
  showToast("Mapel dihapus.");
  await refreshAllData();
}

function renderMapelList() {
  const c = document.getElementById("mapel-list-container");
  if (!mapelData.length) {
    c.innerHTML = `<div class="col-span-full bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-sm text-slate-400">Belum ada mata pelajaran. Klik <strong>+ Tambah Mapel</strong> untuk memulai.</div>`;
    return;
  }
  c.innerHTML = mapelData
    .map((m) => {
      const st = getMapelSettings(m.id);
      const frek = formatFrekuensiMinggu(st.jpm, st.jpp, st.pola);
      const tpCount = atpData.filter((t) => t.mapel_id === m.id).length;
      return `
      <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-3">
        <div class="space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-slate-900">${escapeHTML(m.nama_mapel)}</h3>
              <p class="text-xs text-slate-500">${escapeHTML(m.fase)} • Kelas ${escapeHTML(m.kelas)} • TA ${escapeHTML(m.tahun_ajaran || "2026/2027")}</p>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button onclick="openMapelModal('${m.id}')" title="Edit Mapel" class="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50"><i data-lucide="pencil" class="w-4 h-4"></i></button>
              <button onclick="deleteMapel('${m.id}')" title="Hapus Mapel" class="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
            </div>
          </div>
          <div class="flex flex-wrap gap-1.5 text-[11px] font-semibold">
            <span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">${st.jpm} JP/mg</span>
            <span class="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200">${st.jpp} JP/pertemuan</span>
            <span class="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200">${frek}</span>
            <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">${st.mnt} mnt/JP (${st.jpp * st.mnt} mnt/pert)</span>
            <span class="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800">${tpCount} TP</span>
          </div>
          <p class="text-xs text-slate-600 line-clamp-3 bg-slate-50 p-2.5 rounded-xl border border-slate-100">${escapeHTML(m.isi_cp)}</p>
        </div>
        ${m.nama_file_cp ? `<p class="text-[11px] text-slate-400 truncate">📎 ${escapeHTML(m.nama_file_cp)}</p>` : ""}
      </div>`;
    })
    .join("");
  if (window.lucide) window.lucide.createIcons();
}

// =====================================================================
// SUBMENU 2: KALDIK & JADWAL GURU
// =====================================================================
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
  document.getElementById("kaldik-form").reset();
  document.getElementById("kaldik-ta").value = "2026/2027";
  showToast("Dokumen Kaldik disimpan.");
  await fetchKaldik();
  updateProgressBadges();
});

async function deleteKaldik(id) {
  if (!confirm("Hapus tautan Kaldik ini?")) return;
  await supabaseClient.from("dokumen_kaldik").delete().eq("id", id);
  await fetchKaldik();
  updateProgressBadges();
}

function renderKaldikList() {
  const c = document.getElementById("kaldik-list-container");
  if (!kaldikData.length) {
    c.innerHTML = `<p class="text-xs text-slate-400">Belum ada dokumen Kaldik.</p>`;
    return;
  }
  c.innerHTML = kaldikData
    .map(
      (k) => `
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
      <div class="min-w-0">
        <a href="${escapeHTML(k.link_drive)}" target="_blank" rel="noopener" class="text-xs font-bold text-blue-700 hover:underline block truncate">🔗 ${escapeHTML(k.nama_kaldik)}</a>
        <p class="text-[11px] text-slate-500">TA ${escapeHTML(k.tahun_ajaran || "-")} • ${escapeHTML(k.semester || "-")}</p>
        ${k.catatan_minggu_efektif ? `<p class="text-[11px] text-slate-600 mt-1 line-clamp-2">${escapeHTML(k.catatan_minggu_efektif)}</p>` : ""}
      </div>
      <button onclick="deleteKaldik('${k.id}')" class="text-slate-400 hover:text-rose-600 shrink-0"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
    </div>`
    )
    .join("");
  if (window.lucide) window.lucide.createIcons();
}

document.getElementById("jadwal-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = document.getElementById("jadwal-mapel-id").value;
  const m = mapelData.find((x) => x.id === mapelId);
  if (!m) return showToast("Pilih mata pelajaran dulu.", "error");
  const payload = {
    user_id: currentUser.id,
    mapel_id: mapelId,
    nama_mapel: m.nama_mapel,
    kelas: document.getElementById("jadwal-kelas").value.trim(),
    hari: document.getElementById("jadwal-hari").value,
    jam_ke: document.getElementById("jadwal-jam").value.trim(),
    jumlah_jam: Number(document.getElementById("jadwal-jumlah-jam").value) || 2,
  };
  const { error } = await supabaseClient.from("jadwal_guru").insert([payload]);
  if (error) return showToast(error.message, "error");
  showToast("Jadwal mengajar ditambahkan.");
  await fetchJadwal();
  renderJadwalTable();
  updateProgressBadges();
  renderDashboard();
});

async function deleteJadwal(id) {
  if (!confirm("Hapus baris jadwal ini?")) return;
  await supabaseClient.from("jadwal_guru").delete().eq("id", id);
  await fetchJadwal();
  renderJadwalTable();
  updateProgressBadges();
  renderDashboard();
}

async function applyScheduleToMapel(mapelId, jpm, jpp, polaStr) {
  saveMapelExtraLocal(mapelId, { jp_per_pertemuan: jpp, pola_pertemuan: polaStr });
  let res = await supabaseClient
    .from("mata_pelajaran")
    .update({ jp_per_minggu: jpm, jp_per_pertemuan: jpp, pola_pertemuan: polaStr || null })
    .eq("id", mapelId);
  if (res.error && /column.*does not exist/i.test(res.error.message)) {
    res = await supabaseClient.from("mata_pelajaran").update({ jp_per_minggu: jpm }).eq("id", mapelId);
  }
  if (res.error) return showToast(res.error.message, "error");
  showToast(`Diterapkan: ${jpm} JP/minggu • ${jpp} JP/pertemuan!`);
  await fetchMapel();
  populateAllMapelDropdowns();
  renderDashboard();
}

function renderJadwalTable() {
  const tbody = document.getElementById("jadwal-tbody");
  const totalJp = jadwalData.reduce((a, b) => a + Number(b.jumlah_jam || 0), 0);
  document.getElementById("jadwal-total-jp").textContent = `Total: ${totalJp} JP/minggu`;

  if (!jadwalData.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-400">Belum ada jadwal mengajar.</td></tr>`;
    document.getElementById("jadwal-deteksi-box").classList.add("hidden");
    return;
  }

  tbody.innerHTML = jadwalData
    .map(
      (j) => `
    <tr class="hover:bg-slate-50">
      <td class="py-2.5 px-3 font-semibold">${escapeHTML(j.hari)}</td>
      <td class="py-2.5 px-3">${escapeHTML(j.jam_ke)}</td>
      <td class="py-2.5 px-3">${escapeHTML(j.nama_mapel)}</td>
      <td class="py-2.5 px-3 font-medium text-emerald-700">${escapeHTML(j.kelas)}</td>
      <td class="py-2.5 px-3 text-center"><span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold">${j.jumlah_jam} JP</span></td>
      <td class="py-2.5 px-3 text-center"><button onclick="deleteJadwal('${j.id}')" class="text-slate-400 hover:text-rose-600"><i data-lucide="trash-2" class="w-4 h-4"></i></button></td>
    </tr>`
    )
    .join("");

  // Deteksi pola per mapel-kelas pertama
  const byMapel = {};
  jadwalData.forEach((j) => {
    const key = `${j.mapel_id}||${j.kelas}`;
    if (!byMapel[key]) byMapel[key] = { mapel_id: j.mapel_id, nama: j.nama_mapel, kelas: j.kelas, sessions: [] };
    byMapel[key].sessions.push(Number(j.jumlah_jam || 0));
  });
  const deteksiItems = Object.values(byMapel).map((g) => {
    const sum = g.sessions.reduce((a, b) => a + b, 0);
    const sameAll = g.sessions.every((v) => v === g.sessions[0]);
    const avg = Math.round(sum / g.sessions.length);
    const pola = sameAll ? "" : g.sessions.join(",");
    return `<div class="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-emerald-200">
      <span><strong>${escapeHTML(g.nama)} (${escapeHTML(g.kelas)})</strong>: ${sum} JP/mg • ${g.sessions.length}×/mg • ${sameAll ? `${g.sessions[0]} JP/pert` : `pola ${g.sessions.join("+")} JP`}</span>
      ${g.mapel_id ? `<button type="button" onclick="applyScheduleToMapel('${g.mapel_id}', ${sum}, ${avg}, '${pola}')" class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]">Terapkan ke Mapel</button>` : ""}
    </div>`;
  });
  const dBox = document.getElementById("jadwal-deteksi-box");
  dBox.innerHTML = `<p class="font-bold text-emerald-900">Deteksi Otomatis dari Jadwal Mengajar:</p>` + deteksiItems.join("");
  dBox.classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
}

// =====================================================================
// HELPER PANGGIL API AI
// =====================================================================
async function callAI(payload) {
  const res = await fetch("/api/ai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Gagal memproses AI.");
  return data;
}

async function savePerangkatDoc(mapelId, jenis, judul, html) {
  const { data, error } = await supabaseClient
    .from("dokumen_perangkat")
    .insert([{ user_id: currentUser.id, mapel_id: mapelId || null, jenis_dokumen: jenis, judul_dokumen: judul, konten_html: html }])
    .select();
  if (error) {
    showToast("Gagal menyimpan arsip: " + error.message, "warning");
    return null;
  }
  await fetchPerangkat();
  updateProgressBadges();
  return data?.[0] || null;
}

function renderHistoryList(containerId, jenis, outputContainerId, wordBtnId, extraBtnIds = []) {
  const c = document.getElementById(containerId);
  const docs = perangkatData.filter((d) => d.jenis_dokumen === jenis);
  if (!docs.length) {
    c.innerHTML = `<p class="text-xs text-slate-400">Belum ada arsip tersimpan.</p>`;
    return;
  }
  c.innerHTML = docs
    .map(
      (d) => `
    <div class="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
      <div class="min-w-0">
        <p class="text-xs font-bold text-slate-800 truncate">${escapeHTML(d.judul_dokumen)}</p>
        <p class="text-[11px] text-slate-400">${new Date(d.created_at).toLocaleString("id-ID")}</p>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button onclick="openSavedDoc('${d.id}', '${outputContainerId}', '${wordBtnId}', ${JSON.stringify(extraBtnIds).replace(/"/g, "&quot;")})" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold">Buka</button>
        <button onclick="deletePerangkatDoc('${d.id}')" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
      </div>
    </div>`
    )
    .join("");
  if (window.lucide) window.lucide.createIcons();
}

function openSavedDoc(id, outputContainerId, wordBtnId, extraBtnIds = []) {
  const d = perangkatData.find((x) => x.id === id);
  if (!d) return;
  document.getElementById(outputContainerId).innerHTML = stripEmbeddedProsemJson(d.konten_html);
  const wb = document.getElementById(wordBtnId);
  if (wb) wb.disabled = false;
  (extraBtnIds || []).forEach((bid) => {
    const b = document.getElementById(bid);
    if (b) b.disabled = false;
  });
  document.getElementById(outputContainerId).scrollIntoView({ behavior: "smooth", block: "start" });
}

async function deletePerangkatDoc(id) {
  if (!confirm("Hapus arsip dokumen ini?")) return;
  await supabaseClient.from("dokumen_perangkat").delete().eq("id", id);
  await fetchPerangkat();
  syncAllProsemCacheFromPerangkat();
  renderRpeHistory();
  renderProtaHistory();
  renderRppHistory();
  renderLkpdHistory();
  renderAsesmenHistory();
  updateProgressBadges();
  renderDashboard();
}

// =====================================================================
// SUBMENU 3: RPE
// =====================================================================
function updateRpeInfoWaktu() {
  const mid = document.getElementById("rpe-mapel-id").value;
  const box = document.getElementById("rpe-info-waktu");
  if (!mid) { box.textContent = "Pilih mata pelajaran untuk melihat perhitungan JP per minggu & JP tiap pertemuan."; return; }
  const st = getMapelSettings(mid);
  box.innerHTML = `<strong>Pengaturan Waktu Mapel:</strong> ${st.jpm} JP/minggu • <strong>${st.jpp} JP/pertemuan</strong> (${formatFrekuensiMinggu(st.jpm, st.jpp, st.pola)}) • ${st.mnt} menit/JP (${st.jpp * st.mnt} menit/pertemuan).`;
}

document.getElementById("rpe-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mid = document.getElementById("rpe-mapel-id").value;
  const m = mapelData.find((x) => x.id === mid);
  if (!m) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");
  const st = getMapelSettings(mid);
  const semester = document.getElementById("rpe-semester").value;
  const btn = document.getElementById("btn-generate-rpe");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun RPE...</span>`;
  if (window.lucide) window.lucide.createIcons();

  try {
    const jadwalTeks = jadwalData
      .filter((j) => j.mapel_id === mid)
      .map((j) => `${j.hari} jam ${j.jam_ke} (${j.jumlah_jam} JP, ${j.kelas})`)
      .join("; ");
    const kaldikTeks = kaldikData.map((k) => `${k.nama_kaldik} (${k.semester}): ${k.catatan_minggu_efektif || ""}`).join("\n");
    const res = await callAI({
      jenis: "RPE",
      mapel: m.nama_mapel,
      kelas: m.kelas,
      fase: m.fase,
      sekolah: profilData?.nama_sekolah || "",
      namaGuru: currentUser.user_metadata?.nama || currentUser.email,
      jpPerMinggu: st.jpm,
      jpPerPertemuan: st.jpp,
      frekuensiMinggu: formatFrekuensiMinggu(st.jpm, st.jpp, st.pola),
      menitPerJp: st.mnt,
      polaPertemuan: st.pola,
      semester,
      tahunAjaran: m.tahun_ajaran || "2026/2027",
      jadwalTeks,
      kaldikTeks,
      referensiCP: m.isi_cp,
      detail: document.getElementById("rpe-catatan").value.trim(),
    });
    document.getElementById("rpe-output-container").innerHTML = res.result;
    document.getElementById("btn-word-rpe").disabled = false;
    await savePerangkatDoc(mid, "RPE", `RPE — ${m.nama_mapel} (${semester})`, res.result);
    renderRpeHistory();
    renderDashboard();
    showToast(`RPE berhasil dibuat (${res.modelUsed || "AI"})!`);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Proses RPE Sekarang</span>`;
    if (window.lucide) window.lucide.createIcons();
  }
});

function renderRpeHistory() {
  renderHistoryList("rpe-history-list", "RPE", "rpe-output-container", "btn-word-rpe");
}

// =====================================================================
// SUBMENU 4: ATP (TAKSONOMI SOLO + FLOWCHART + CRUD)
// =====================================================================
function getAtpByMapel(mapelId) {
  return atpData
    .filter((t) => t.mapel_id === mapelId)
    .sort((a, b) => Number(a.urutan || 0) - Number(b.urutan || 0));
}

async function generateAtpAI() {
  const mid = document.getElementById("atp-mapel-id").value;
  const m = mapelData.find((x) => x.id === mid);
  if (!m) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");
  const st = getMapelSettings(mid);
  const btn = document.getElementById("btn-generate-atp");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menganalisis CP...</span>`;
  if (window.lucide) window.lucide.createIcons();

  try {
    const rpeDoc = perangkatData.find((d) => d.jenis_dokumen === "RPE" && d.mapel_id === mid);
    const rpeTeks = rpeDoc ? rpeDoc.konten_html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "";
    const res = await callAI({
      jenis: "ATP",
      mapel: m.nama_mapel,
      fase: m.fase,
      kelas: m.kelas,
      jpPerMinggu: st.jpm,
      jpPerPertemuan: st.jpp,
      frekuensiMinggu: formatFrekuensiMinggu(st.jpm, st.jpp, st.pola),
      menitPerJp: st.mnt,
      referensiCP: m.isi_cp,
      rpeTeks,
      catatanKonteks: document.getElementById("atp-konteks").value.trim(),
    });
    const items = res.items || [];
    if (!items.length) throw new Error("AI tidak mengembalikan daftar TP.");

    // Ganti ATP lama untuk mapel ini
    const hasExisting = getAtpByMapel(mid).length > 0;
    if (hasExisting && !confirm(`Ditemukan ${items.length} TP baru dari AI. Ganti seluruh TP lama untuk mapel ini?`)) {
      return;
    }
    if (hasExisting) {
      await supabaseClient.from("atp_tp").delete().eq("mapel_id", mid);
    }

    const baseRows = items.map((it, i) => ({
      user_id: currentUser.id,
      mapel_id: mid,
      urutan: i + 1,
      semester: it.semester || (i < Math.ceil(items.length / 2) ? "Ganjil" : "Genap"),
      kode_tp: normalizeKodeTp(it.kode_tp, i),
      elemen: it.elemen || "-",
      capaian_pembelajaran: it.capaian_pembelajaran || "-",
      level_solo: it.level_solo || "Relational",
      tujuan_pembelajaran: it.tujuan_pembelajaran || "-",
      topik_materi: it.topik_materi || "-",
      strategi_model: it.strategi_model || "Discovery Learning",
      metode_pembelajaran: it.metode_pembelajaran || "Diskusi & Praktik",
      alokasi_jp: Number(it.alokasi_jp) || st.jpp * 2,
    }));
    const { error } = await supabaseClient.from("atp_tp").insert(baseRows);
    if (error) throw error;

    await fetchAtp();
    renderAtpView();
    populateRppTpSelect();
    populateJurnalTpDropdown();
    updateProgressBadges();
    renderDashboard();
    showToast(`Berhasil menyusun ${items.length} TP (${res.modelUsed || "AI"})!`);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i> Analisis CP → ATP`;
    if (window.lucide) window.lucide.createIcons();
  }
}

function renderAtpView() {
  const mid = document.getElementById("atp-mapel-id").value;
  const list = getAtpByMapel(mid);
  const st = mid ? getMapelSettings(mid) : { jpm: 2, jpp: 2, mnt: 45 };

  // Stats Bar
  const gj = list.filter((t) => !(t.semester || "").toLowerCase().includes("genap")).reduce((s, t) => s + getEffectiveTpJp(t).jp, 0);
  const gn = list.filter((t) => (t.semester || "").toLowerCase().includes("genap")).reduce((s, t) => s + getEffectiveTpJp(t).jp, 0);
  const synced = list.filter((t) => getEffectiveTpJp(t).isSynced).length;
  document.getElementById("atp-stats-bar").innerHTML = `
    <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">Total: ${list.length} TP</span>
    <span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-semibold">Ganjil: ${gj} JP (±${Math.ceil(gj / st.jpp)} pert)</span>
    <span class="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 font-semibold">Genap: ${gn} JP (±${Math.ceil(gn / st.jpp)} pert)</span>
    <span class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold">Tersinkron Prosem: ${synced} TP</span>
  `;

  // Flowchart Grid 3 kolom dengan anak panah
  const fc = document.getElementById("atp-flowchart-container");
  if (!list.length) {
    fc.innerHTML = `<p class="text-xs text-slate-400 py-6 text-center">Belum ada TP untuk ditampilkan. Klik <strong>Analisis CP → ATP</strong> atau <strong>+ Tambah TP</strong>.</p>`;
  } else {
    let html = `<table style="border-collapse:collapse;width:100%;font-size:12px;">`;
    for (let i = 0; i < list.length; i += 3) {
      const row = list.slice(i, i + 3);
      html += `<tr>`;
      for (let c = 0; c < 3; c++) {
        const tp = row[c];
        if (tp) {
          const eff = getEffectiveTpJp(tp);
          const isGanjil = !(tp.semester || "").toLowerCase().includes("genap");
          const bg = isGanjil ? "#ecfdf5" : "#eff6ff";
          const br = isGanjil ? "#059669" : "#2563eb";
          html += `<td style="border:2px solid ${br};background:${bg};padding:10px;border-radius:8px;vertical-align:top;width:30%;">
            <div style="font-weight:700;color:${br};margin-bottom:4px;">${escapeHTML(tp.kode_tp || "TP")} • ${escapeHTML(tp.semester)} • ${eff.jp} JP${eff.isSynced && eff.jp !== eff.atpJp ? ` <span style="font-size:10px;color:#b45309;">(ATP ${eff.atpJp})</span>` : ""}</div>
            <div style="font-weight:600;color:#0f172a;margin-bottom:3px;">${escapeHTML(tp.topik_materi)}</div>
            <div style="font-size:10px;color:#475569;">SOLO: ${escapeHTML(tp.level_solo || "-")}</div>
          </td>`;
        } else {
          html += `<td style="width:30%;"></td>`;
        }
        if (c < 2) {
          const hasArrow = row[c] && row[c + 1];
          html += `<td style="text-align:center;font-size:18px;font-weight:bold;color:#64748b;width:5%;">${hasArrow ? "➔" : ""}</td>`;
        }
      }
      html += `</tr>`;
      if (i + 3 < list.length) {
        html += `<tr><td colspan="5" style="text-align:center;font-size:16px;font-weight:bold;color:#64748b;padding:4px 0;">⬇</td></tr>`;
      }
    }
    html += `</table>`;
    fc.innerHTML = html;
  }

  // Tabel 7 kolom + Prosem JP
  const tbody = document.getElementById("atp-tbody");
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="py-8 text-center text-slate-400">Belum ada data ATP.</td></tr>`;
    return;
  }
  tbody.innerHTML = list
    .map((tp, idx) => {
      const eff = getEffectiveTpJp(tp);
      return `
      <tr class="hover:bg-slate-50 align-top">
        <td class="py-2.5 px-2.5 text-center font-bold">${tp.urutan || idx + 1}<br><span class="text-[10px] font-medium px-1.5 py-0.5 rounded ${tp.semester === "Genap" ? "bg-blue-50 text-blue-700" : "bg-emerald-50 text-emerald-700"}">${escapeHTML(tp.semester)}</span></td>
        <td class="py-2.5 px-2.5">${escapeHTML(tp.elemen || "-")}</td>
        <td class="py-2.5 px-2.5"><strong class="text-emerald-700">${escapeHTML(tp.kode_tp || "TP")}</strong> <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">${escapeHTML(tp.level_solo || "-")}</span><br>${escapeHTML(tp.tujuan_pembelajaran)}</td>
        <td class="py-2.5 px-2.5 font-medium">${escapeHTML(tp.topik_materi)}</td>
        <td class="py-2.5 px-2.5 text-slate-600">${escapeHTML(tp.strategi_model || "-")}<br><span class="text-[11px]">${escapeHTML(tp.metode_pembelajaran || "")}</span></td>
        <td class="py-2.5 px-2.5 text-center font-semibold">${tp.alokasi_jp} JP</td>
        <td class="py-2.5 px-2.5 text-center">${eff.isSynced ? `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">${eff.jp} JP</span>` : `<span class="text-slate-400">-</span>`}</td>
        <td class="py-2.5 px-2.5 text-center whitespace-nowrap space-x-1">
          <button onclick="moveTp('${tp.id}', -1)" title="Naik" class="p-1 text-slate-500 hover:text-slate-900">▲</button>
          <button onclick="moveTp('${tp.id}', 1)" title="Turun" class="p-1 text-slate-500 hover:text-slate-900">▼</button>
          <button onclick="openTpModal('${tp.id}')" title="Edit" class="p-1 text-emerald-600 hover:text-emerald-800"><i data-lucide="pencil" class="w-3.5 h-3.5 inline"></i></button>
          <button onclick="deleteTp('${tp.id}')" title="Hapus" class="p-1 text-rose-500 hover:text-rose-700"><i data-lucide="trash-2" class="w-3.5 h-3.5 inline"></i></button>
        </td>
      </tr>`;
    })
    .join("");
  if (window.lucide) window.lucide.createIcons();
}

function openTpModal(id = null) {
  const mid = document.getElementById("atp-mapel-id").value;
  if (!mid) return showToast("Pilih mata pelajaran dulu.", "warning");
  document.getElementById("tp-form").reset();
  document.getElementById("tp-id").value = "";
  if (id) {
    const tp = atpData.find((x) => x.id === id);
    if (!tp) return;
    document.getElementById("modal-tp-title").textContent = "Edit Tujuan Pembelajaran";
    document.getElementById("tp-id").value = tp.id;
    document.getElementById("tp-kode").value = tp.kode_tp || "TP-01";
    document.getElementById("tp-semester").value = tp.semester || "Ganjil";
    document.getElementById("tp-urutan").value = tp.urutan || 1;
    document.getElementById("tp-solo").value = tp.level_solo || "Relational";
    document.getElementById("tp-elemen").value = tp.elemen || "";
    document.getElementById("tp-cp").value = tp.capaian_pembelajaran || "";
    document.getElementById("tp-tp").value = tp.tujuan_pembelajaran || "";
    document.getElementById("tp-topik").value = tp.topik_materi || "";
    document.getElementById("tp-strategi").value = tp.strategi_model || "Discovery Learning";
    document.getElementById("tp-metode").value = tp.metode_pembelajaran || "";
    document.getElementById("tp-jp").value = tp.alokasi_jp || 6;
    const eff = getEffectiveTpJp(tp);
    document.getElementById("tp-jp-prosem").value = eff.isSynced ? eff.jp : "";
  } else {
    const nextNum = getAtpByMapel(mid).length + 1;
    document.getElementById("modal-tp-title").textContent = "Tambah Tujuan Pembelajaran";
    document.getElementById("tp-kode").value = `TP-${String(nextNum).padStart(2, "0")}`;
    document.getElementById("tp-urutan").value = nextNum;
    const st = getMapelSettings(mid);
    document.getElementById("tp-jp").value = st.jpp * 2;
  }
  document.getElementById("modal-tp").classList.remove("hidden");
}

function closeTpModal() {
  document.getElementById("modal-tp").classList.add("hidden");
}

document.getElementById("tp-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mid = document.getElementById("atp-mapel-id").value;
  const id = document.getElementById("tp-id").value;
  const jpProsemRaw = document.getElementById("tp-jp-prosem").value;
  const jpProsem = jpProsemRaw !== "" && Number(jpProsemRaw) > 0 ? Number(jpProsemRaw) : null;

  const basePayload = {
    user_id: currentUser.id,
    mapel_id: mid,
    kode_tp: normalizeKodeTp(document.getElementById("tp-kode").value),
    semester: document.getElementById("tp-semester").value,
    urutan: Number(document.getElementById("tp-urutan").value) || 1,
    level_solo: document.getElementById("tp-solo").value,
    elemen: document.getElementById("tp-elemen").value.trim() || "-",
    capaian_pembelajaran: document.getElementById("tp-cp").value.trim() || "-",
    tujuan_pembelajaran: document.getElementById("tp-tp").value.trim(),
    topik_materi: document.getElementById("tp-topik").value.trim(),
    strategi_model: document.getElementById("tp-strategi").value.trim() || "Discovery Learning",
    metode_pembelajaran: document.getElementById("tp-metode").value.trim() || "Diskusi",
    alokasi_jp: Number(document.getElementById("tp-jp").value) || 6,
  };
  const fullPayload = { ...basePayload, jp_prosem: jpProsem };

  let res;
  if (id) {
    res = await supabaseClient.from("atp_tp").update(fullPayload).eq("id", id).select();
    if (res.error && /column.*does not exist/i.test(res.error.message)) {
      res = await supabaseClient.from("atp_tp").update(basePayload).eq("id", id).select();
    }
  } else {
    res = await supabaseClient.from("atp_tp").insert([fullPayload]).select();
    if (res.error && /column.*does not exist/i.test(res.error.message)) {
      res = await supabaseClient.from("atp_tp").insert([basePayload]).select();
    }
  }
  if (res.error) return showToast(res.error.message, "error");

  if (jpProsem) {
    await persistProsemSyncMap(mid, [{ id: res.data?.[0]?.id || id, kode_tp: basePayload.kode_tp, semester: basePayload.semester, jp_prosem: jpProsem }]);
  }
  closeTpModal();
  await fetchAtp();
  renderAtpView();
  populateRppTpSelect();
  populateJurnalTpDropdown();
  updateProgressBadges();
  renderDashboard();
  showToast("TP berhasil disimpan!");
});

async function moveTp(id, dir) {
  const mid = document.getElementById("atp-mapel-id").value;
  const list = getAtpByMapel(mid);
  const idx = list.findIndex((t) => t.id === id);
  const swapIdx = idx + dir;
  if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return;
  const a = list[idx], b = list[swapIdx];
  await supabaseClient.from("atp_tp").update({ urutan: swapIdx + 1 }).eq("id", a.id);
  await supabaseClient.from("atp_tp").update({ urutan: idx + 1 }).eq("id", b.id);
  await fetchAtp();
  renderAtpView();
}

async function deleteTp(id) {
  if (!confirm("Hapus TP ini?")) return;
  await supabaseClient.from("atp_tp").delete().eq("id", id);
  await fetchAtp();
  renderAtpView();
  populateRppTpSelect();
  renderDashboard();
}

function downloadAtpWord() {
  const mid = document.getElementById("atp-mapel-id").value;
  const m = mapelData.find((x) => x.id === mid);
  const list = getAtpByMapel(mid);
  if (!m || !list.length) return showToast("Belum ada data ATP untuk diunduh.", "warning");
  const st = getMapelSettings(mid);
  const flowchartHtml = document.getElementById("atp-flowchart-container").innerHTML;
  const rowsHtml = list
    .map((tp) => {
      const eff = getEffectiveTpJp(tp);
      return `<tr>
        <td>${escapeHTML(tp.elemen || "-")}</td>
        <td>${escapeHTML(tp.capaian_pembelajaran || "-")}</td>
        <td><strong>${escapeHTML(tp.kode_tp || "TP")}</strong> (${escapeHTML(tp.level_solo || "-")})<br>${escapeHTML(tp.tujuan_pembelajaran)}</td>
        <td>${escapeHTML(tp.topik_materi)}</td>
        <td>${escapeHTML(tp.strategi_model || "-")}</td>
        <td>${escapeHTML(tp.metode_pembelajaran || "-")}</td>
        <td style="text-align:center;">${eff.jp} JP${eff.isSynced && eff.jp !== eff.atpJp ? `<br><small>(ATP: ${eff.atpJp})</small>` : ""}</td>
      </tr>`;
    })
    .join("");
  const html = `<h3>ALUR TUJUAN PEMBELAJARAN (ATP)</h3>
    <p><strong>Mata Pelajaran:</strong> ${escapeHTML(m.nama_mapel)} | <strong>Fase/Kelas:</strong> ${escapeHTML(m.fase)} / ${escapeHTML(m.kelas)} | <strong>Waktu:</strong> ${st.jpm} JP/minggu (${st.jpp} JP/pertemuan)</p>
    <h4>I. Bagan Alur Visual</h4>${flowchartHtml}
    <h4>II. Matriks Rincian ATP</h4>
    <table><thead><tr><th>Elemen</th><th>Capaian Pembelajaran</th><th>Kode & TP</th><th>Materi</th><th>Model/Strategi</th><th>Metode</th><th>JP</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
  exportHtmlAsWord(html, `ATP_${m.nama_mapel}`, true);
}

// =====================================================================
// SUBMENU 5: PROTA & PROMES (+ EDITOR KONDISIAN JP)
// =====================================================================
function renderProtaJpEditor() {
  const mid = document.getElementById("prota-mapel-id").value;
  const smtFilter = document.getElementById("prota-semester").value;
  const badge = document.getElementById("prota-waktu-badge");
  const tbody = document.getElementById("prota-jp-editor-tbody");
  if (!mid) {
    badge.textContent = "Pilih mata pelajaran terlebih dahulu.";
    tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-slate-400">Belum ada mapel dipilih.</td></tr>`;
    return;
  }
  const st = getMapelSettings(mid);
  badge.innerHTML = `<strong>Pengaturan Waktu Mapel:</strong> ${st.jpm} JP/minggu • <strong>${st.jpp} JP/pertemuan</strong> (${formatFrekuensiMinggu(st.jpm, st.jpp, st.pola)}) • ${st.mnt} menit/JP.`;

  let list = getAtpByMapel(mid);
  if (smtFilter === "Ganjil") list = list.filter((t) => !(t.semester || "").toLowerCase().includes("genap"));
  if (smtFilter === "Genap") list = list.filter((t) => (t.semester || "").toLowerCase().includes("genap"));

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-slate-400">Belum ada TP untuk semester ini di Submenu 4 (ATP).</td></tr>`;
    document.getElementById("prota-jp-total-atp").textContent = "0";
    document.getElementById("prota-jp-total-prosem").textContent = "0";
    return;
  }

  let totAtp = 0, totProsem = 0;
  tbody.innerHTML = list
    .map((tp) => {
      const eff = getEffectiveTpJp(tp);
      totAtp += Number(tp.alokasi_jp || 0);
      totProsem += eff.jp;
      const dist = hitungDistribusiPertemuan(eff.jp, st.jpp, st.mnt, st.pola);
      const diff = eff.jp - Number(tp.alokasi_jp || 0);
      const statusHtml = eff.isSynced
        ? `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">Tersinkron ${diff !== 0 ? `(${diff > 0 ? "+" : ""}${diff} JP)` : ""}</span>`
        : `<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">Default ATP</span>`;
      return `
      <tr class="hover:bg-slate-50">
        <td class="py-2 px-2.5 font-bold text-emerald-700">${escapeHTML(tp.kode_tp || "TP")}</td>
        <td class="py-2 px-2.5">${escapeHTML(tp.semester)}</td>
        <td class="py-2 px-2.5 max-w-xs truncate">${escapeHTML(tp.topik_materi)}</td>
        <td class="py-2 px-2.5 text-center">${tp.alokasi_jp} JP</td>
        <td class="py-2 px-2.5 text-center">
          <input type="number" min="1" max="200" data-tp-id="${tp.id}" data-kode-tp="${escapeHTML(tp.kode_tp)}" data-smt="${escapeHTML(tp.semester)}" value="${eff.jp}" class="prota-jp-input w-20 px-2 py-1 border-2 border-emerald-300 rounded-lg text-center font-bold outline-none" oninput="recalcProtaEditorTotals()" />
        </td>
        <td class="py-2 px-2.5 text-center text-slate-600">${dist.jumlahPertemuan} pert (@ ${st.jpp} JP)</td>
        <td class="py-2 px-2.5">${statusHtml}</td>
      </tr>`;
    })
    .join("");
  document.getElementById("prota-jp-total-atp").textContent = totAtp;
  document.getElementById("prota-jp-total-prosem").textContent = totProsem;
}

function recalcProtaEditorTotals() {
  const inputs = Array.from(document.querySelectorAll(".prota-jp-input"));
  const sum = inputs.reduce((a, inp) => a + (Number(inp.value) || 0), 0);
  document.getElementById("prota-jp-total-prosem").textContent = sum;
}

async function saveProsemJpConditioned() {
  const mid = document.getElementById("prota-mapel-id").value;
  if (!mid) return;
  const st = getMapelSettings(mid);
  const items = Array.from(document.querySelectorAll(".prota-jp-input")).map((inp) => {
    const jpVal = Number(inp.value) || 1;
    const dist = hitungDistribusiPertemuan(jpVal, st.jpp, st.mnt, st.pola);
    return {
      id: inp.dataset.tpId,
      kode_tp: inp.dataset.kodeTp,
      semester: inp.dataset.smt,
      jp_prosem: jpVal,
      pertemuan_prosem: dist.jumlahPertemuan,
      catatan: "Dikondisikan Guru di Prota/Promes",
    };
  });
  await persistProsemSyncMap(mid, items);
  renderProtaJpEditor();
  renderAtpView();
  populateRppTpSelect();
  renderDashboard();
  showToast("JP Prosem berhasil disimpan & disinkronkan ke RPP!");
}

async function generateProtaPromesAI() {
  const mid = document.getElementById("prota-mapel-id").value;
  const m = mapelData.find((x) => x.id === mid);
  if (!m) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");
  const st = getMapelSettings(mid);
  const smtFilter = document.getElementById("prota-semester").value;
  let list = getAtpByMapel(mid);
  if (smtFilter === "Ganjil") list = list.filter((t) => !(t.semester || "").toLowerCase().includes("genap"));
  if (smtFilter === "Genap") list = list.filter((t) => (t.semester || "").toLowerCase().includes("genap"));
  if (!list.length) return showToast("Belum ada TP di ATP. Susun Submenu 4 terlebih dahulu.", "warning");

  // Baca nilai JP terbaru dari kotak input editor
  const inputOverride = {};
  document.querySelectorAll(".prota-jp-input").forEach((inp) => {
    inputOverride[inp.dataset.tpId] = Number(inp.value) || 0;
  });
  const daftarTP = list.map((t) => {
    const eff = getEffectiveTpJp(t);
    return {
      ...t,
      jp_prosem: inputOverride[t.id] > 0 ? inputOverride[t.id] : eff.jp,
    };
  });

  const btn = document.getElementById("btn-generate-prota");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun Prota & Promes...</span>`;
  if (window.lucide) window.lucide.createIcons();

  try {
    const jadwalTeks = jadwalData
      .filter((j) => j.mapel_id === mid)
      .map((j) => `${j.hari} jam ${j.jam_ke} (${j.jumlah_jam} JP)`)
      .join("; ");
    const kaldikTeks = kaldikData.map((k) => `${k.nama_kaldik}: ${k.catatan_minggu_efektif || ""}`).join("\n");
    const rpeDoc = perangkatData.find((d) => d.jenis_dokumen === "RPE" && d.mapel_id === mid);
    const rpeTeks = rpeDoc ? rpeDoc.konten_html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "";

    const res = await callAI({
      jenis: "PROTA_PROMES",
      mapel: m.nama_mapel,
      fase: m.fase,
      kelas: m.kelas,
      sekolah: profilData?.nama_sekolah || "",
      namaGuru: currentUser.user_metadata?.nama || currentUser.email,
      tahunAjaran: m.tahun_ajaran || "2026/2027",
      semester: smtFilter,
      jpPerMinggu: st.jpm,
      jpPerPertemuan: st.jpp,
      frekuensiMinggu: formatFrekuensiMinggu(st.jpm, st.jpp, st.pola),
      polaPertemuan: st.pola,
      menitPerJp: st.mnt,
      jadwalTeks,
      kaldikTeks,
      rpeTeks,
      daftarTP,
      detail: document.getElementById("prota-catatan").value.trim(),
    });

    // Simpan prosemMap ke DB & cache
    const mapToSave =
      res.prosemMap && res.prosemMap.length
        ? res.prosemMap.map((pm) => {
            const matchTp = list.find((t) => normalizeKodeTp(t.kode_tp) === normalizeKodeTp(pm.kode_tp));
            return { ...pm, id: matchTp?.id || null };
          })
        : daftarTP.map((t) => ({
            id: t.id,
            kode_tp: t.kode_tp,
            semester: t.semester,
            jp_prosem: t.jp_prosem,
            pertemuan_prosem: hitungDistribusiPertemuan(t.jp_prosem, st.jpp, st.mnt, st.pola).jumlahPertemuan,
          }));

    const finalHtmlStored = embedProsemJson(res.result, mapToSave);
    document.getElementById("prota-output-container").innerHTML = stripEmbeddedProsemJson(res.result);
    document.getElementById("btn-word-prota").disabled = false;
    await savePerangkatDoc(mid, "PROTA_PROMES", `Prota & Promes — ${m.nama_mapel} (${smtFilter})`, finalHtmlStored);
    await persistProsemSyncMap(mid, mapToSave);
    renderProtaJpEditor();
    renderProtaHistory();
    populateRppTpSelect();
    renderDashboard();
    showToast(`Prota & Promes jadi & JP otomatis tersinkron ke RPP!`);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i> Proses Prota & Promes`;
    if (window.lucide) window.lucide.createIcons();
  }
}

function renderProtaHistory() {
  renderHistoryList("prota-history-list", "PROTA_PROMES", "prota-output-container", "btn-word-prota");
}

// =====================================================================
// MODAL SINKRONISASI JP PROSEM -> RPP
// =====================================================================
function openProsemSyncModal(sourceView = "rpp") {
  const mid =
    sourceView === "prota"
      ? document.getElementById("prota-mapel-id").value
      : document.getElementById("rpp-mapel-id").value;
  if (!mid) return showToast("Pilih mata pelajaran terlebih dahulu.", "warning");
  activeSyncModalMapelId = mid;
  const list = getAtpByMapel(mid);
  const st = getMapelSettings(mid);
  const latestProta = perangkatData.find((d) => d.jenis_dokumen === "PROTA_PROMES" && d.mapel_id === mid);
  document.getElementById("prosem-sync-source-info").textContent = latestProta
    ? `Dokumen Prosem ditemukan: "${latestProta.judul_dokumen}". Klik Auto-Baca atau edit manual:`
    : `Belum ada arsip Prosem untuk mapel ini. Bapak tetap bisa menyesuaikan JP tiap TP secara manual:`;

  const tbody = document.getElementById("prosem-sync-tbody");
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-slate-400">Belum ada TP di Submenu 4 (ATP).</td></tr>`;
  } else {
    tbody.innerHTML = list
      .map((tp) => {
        const eff = getEffectiveTpJp(tp);
        const dist = hitungDistribusiPertemuan(eff.jp, st.jpp, st.mnt, st.pola);
        const diff = eff.jp - Number(tp.alokasi_jp || 0);
        return `<tr>
          <td class="py-2 px-2.5 font-bold text-emerald-700">${escapeHTML(tp.kode_tp || "TP")}</td>
          <td class="py-2 px-2.5">${escapeHTML(tp.semester)}</td>
          <td class="py-2 px-2.5 max-w-xs truncate">${escapeHTML(tp.topik_materi)}</td>
          <td class="py-2 px-2.5 text-center">${tp.alokasi_jp} JP</td>
          <td class="py-2 px-2.5 text-center">
            <input type="number" min="1" max="200" class="modal-sync-input w-20 px-2 py-1 border-2 border-emerald-300 rounded-lg text-center font-bold" data-tp-id="${tp.id}" data-kode-tp="${escapeHTML(tp.kode_tp)}" data-smt="${escapeHTML(tp.semester)}" data-atp-jp="${tp.alokasi_jp}" value="${eff.jp}" oninput="updateSyncModalRowInfo(this)" />
          </td>
          <td class="py-2 px-2.5 text-center modal-sync-pert">${dist.jumlahPertemuan} pert (@ ${st.jpp} JP)</td>
          <td class="py-2 px-2.5 text-center font-bold modal-sync-diff ${diff !== 0 ? "text-amber-700" : "text-slate-400"}">${diff > 0 ? "+" : ""}${diff} JP</td>
        </tr>`;
      })
      .join("");
  }
  document.getElementById("modal-prosem-sync").classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
}

function updateSyncModalRowInfo(inp) {
  const tr = inp.closest("tr");
  const st = getMapelSettings(activeSyncModalMapelId);
  const val = Number(inp.value) || 0;
  const atpJp = Number(inp.dataset.atpJp) || 0;
  const diff = val - atpJp;
  const dist = hitungDistribusiPertemuan(Math.max(1, val), st.jpp, st.mnt, st.pola);
  tr.querySelector(".modal-sync-pert").textContent = `${dist.jumlahPertemuan} pert (@ ${st.jpp} JP)`;
  const dEl = tr.querySelector(".modal-sync-diff");
  dEl.textContent = `${diff > 0 ? "+" : ""}${diff} JP`;
  dEl.className = `py-2 px-2.5 text-center font-bold modal-sync-diff ${diff !== 0 ? "text-amber-700" : "text-slate-400"}`;
}

function parseFromSavedProsemHtml() {
  if (!activeSyncModalMapelId) return;
  const latestProta = perangkatData.find((d) => d.jenis_dokumen === "PROTA_PROMES" && d.mapel_id === activeSyncModalMapelId);
  if (!latestProta) return showToast("Belum ada arsip Prosem tersimpan untuk mapel ini.", "warning");
  const embedded = extractEmbeddedProsemJson(latestProta.konten_html);
  const parsedMap = {};
  if (embedded && embedded.length) {
    embedded.forEach((it) => { parsedMap[normalizeKodeTp(it.kode_tp)] = Number(it.jp_prosem); });
  } else {
    const htmlParsed = parseProsemJPFromHtml(latestProta.konten_html);
    Object.entries(htmlParsed).forEach(([k, v]) => { parsedMap[k] = Number(v.jp_prosem); });
  }
  let matched = 0;
  document.querySelectorAll(".modal-sync-input").forEach((inp) => {
    const kode = normalizeKodeTp(inp.dataset.kodeTp);
    if (parsedMap[kode] > 0) {
      inp.value = parsedMap[kode];
      updateSyncModalRowInfo(inp);
      matched++;
    }
  });
  showToast(matched ? `Berhasil membaca ${matched} TP dari Prosem tersimpan! Klik Simpan.` : "Tidak ditemukan kecocokan kode TP di HTML Prosem. Silakan isi manual.", matched ? "success" : "warning");
}

async function saveProsemSyncModal() {
  if (!activeSyncModalMapelId) return;
  const st = getMapelSettings(activeSyncModalMapelId);
  const items = Array.from(document.querySelectorAll(".modal-sync-input")).map((inp) => {
    const jpVal = Number(inp.value) || 1;
    const dist = hitungDistribusiPertemuan(jpVal, st.jpp, st.mnt, st.pola);
    return {
      id: inp.dataset.tpId,
      kode_tp: inp.dataset.kodeTp,
      semester: inp.dataset.smt,
      jp_prosem: jpVal,
      pertemuan_prosem: dist.jumlahPertemuan,
      catatan: "Disinkronkan via Modal Prosem-RPP",
    };
  });
  await persistProsemSyncMap(activeSyncModalMapelId, items);
  closeProsemSyncModal();
  populateRppTpSelect();
  onRppTpChange();
  renderProtaJpEditor();
  renderAtpView();
  renderDashboard();
  showToast("JP Prosem berhasil diterapkan ke RPP!");
}

function closeProsemSyncModal() {
  document.getElementById("modal-prosem-sync").classList.add("hidden");
}

// =====================================================================
// SUBMENU 6: MODUL AJAR / RPP (FIXED JP PROSEM + JP TIAP PERTEMUAN!)
// =====================================================================
function onRppMapelChange() {
  const mid = document.getElementById("rpp-mapel-id").value;
  if (mid) {
    const st = getMapelSettings(mid);
    document.getElementById("rpp-jp-minggu").value = st.jpm;
    document.getElementById("rpp-jp-pertemuan").value = st.jpp;
    document.getElementById("rpp-menit-jp").value = st.mnt;
    document.getElementById("rpp-pola-pertemuan").value = st.pola;
  }
  populateRppTpSelect();
  onRppTpChange();
}

function populateRppTpSelect() {
  const mid = document.getElementById("rpp-mapel-id").value;
  const sel = document.getElementById("rpp-tp-id");
  if (!sel) return;
  const prev = sel.value;
  const list = getAtpByMapel(mid);
  if (!list.length) {
    sel.innerHTML = `<option value="">-- Belum ada TP (susun Submenu 4 ATP dulu) --</option>`;
    return;
  }
  sel.innerHTML = list
    .map((tp) => {
      const eff = getEffectiveTpJp(tp);
      const jpLabel = eff.isSynced && eff.jp !== eff.atpJp
        ? `Prosem: ${eff.jp} JP | ATP: ${eff.atpJp} JP`
        : eff.isSynced
        ? `Prosem: ${eff.jp} JP`
        : `${eff.jp} JP`;
      return `<option value="${tp.id}">[${escapeHTML(tp.kode_tp || "TP")}] (${escapeHTML(tp.semester)}, ${jpLabel}) — ${escapeHTML(tp.topik_materi)}</option>`;
    })
    .join("");
  if (prev && list.some((t) => t.id === prev)) sel.value = prev;
}

function onRppTpChange() {
  const mid = document.getElementById("rpp-mapel-id").value;
  const tpId = document.getElementById("rpp-tp-id").value;
  const tp = atpData.find((t) => t.id === tpId);
  const badge = document.getElementById("rpp-sync-badge");
  const note = document.getElementById("rpp-jp-atp-note");

  if (!tp) {
    badge.classList.add("hidden");
    return;
  }

  const st = getMapelSettings(mid);
  const eff = getEffectiveTpJp(tp);

  // Set otomatis waktu dari Mapel + Prosem!
  document.getElementById("rpp-jp-minggu").value = st.jpm;
  document.getElementById("rpp-jp-pertemuan").value = st.jpp;
  document.getElementById("rpp-menit-jp").value = st.mnt;
  document.getElementById("rpp-pola-pertemuan").value = st.pola;
  document.getElementById("rpp-total-jp").value = eff.jp;
  document.getElementById("rpp-strategi").value = tp.strategi_model || "Discovery Learning";
  document.getElementById("rpp-metode").value = tp.metode_pembelajaran || "Diskusi kelompok dan observasi";

  // Hitung otomatis jumlah pertemuan berdasarkan JP tiap pertemuan (bukan JP per minggu!)
  const dist = hitungDistribusiPertemuan(eff.jp, st.jpp, st.mnt, st.pola);
  document.getElementById("rpp-pertemuan").value = dist.jumlahPertemuan;

  if (eff.isSynced) {
    badge.className = "text-xs px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 flex flex-wrap items-center justify-between gap-2";
    badge.innerHTML = `<span>✅ <strong>Tersinkron dari ${escapeHTML(eff.source)}:</strong> Total JP dikondisikan menjadi <strong>${eff.jp} JP</strong>${eff.jp !== eff.atpJp ? ` (sebelumnya ATP: ${eff.atpJp} JP)` : ""}.</span>
      <button type="button" onclick="openProsemSyncModal('rpp')" class="underline font-bold text-emerald-800">Ubah Penyesuaian</button>`;
    note.textContent = eff.jp !== eff.atpJp ? `Prosem: ${eff.jp} (ATP: ${eff.atpJp})` : `Sesuai Prosem (${eff.jp} JP)`;
  } else {
    badge.className = "text-xs px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 flex flex-wrap items-center justify-between gap-2";
    badge.innerHTML = `<span>ℹ️ Menggunakan alokasi ATP awal (<strong>${eff.atpJp} JP</strong>). Klik tombol di kanan jika jam di Prosem sudah dikondisikan berbeda.</span>
      <button type="button" onclick="openProsemSyncModal('rpp')" class="underline font-bold text-amber-900">Sesuaikan dengan Prosem</button>`;
    note.textContent = `Dari ATP (${eff.atpJp} JP)`;
  }
  badge.classList.remove("hidden");

  recalcRppWaktu("tp");
}

function recalcRppWaktu(trigger = "jpp") {
  const jpm = Math.max(1, Number(document.getElementById("rpp-jp-minggu").value) || 2);
  const jpp = Math.max(1, Number(document.getElementById("rpp-jp-pertemuan").value) || 2);
  const totalJp = Math.max(1, Number(document.getElementById("rpp-total-jp").value) || 6);
  const mnt = Math.max(25, Number(document.getElementById("rpp-menit-jp").value) || 45);
  const pola = document.getElementById("rpp-pola-pertemuan").value.trim();

  // Jika user ubah jpp, totalJp, atau pola -> update otomatis jumlah pertemuan!
  let manualPert = null;
  if (trigger === "pert") {
    manualPert = Math.max(1, Number(document.getElementById("rpp-pertemuan").value) || 1);
  }
  const dist = hitungDistribusiPertemuan(totalJp, jpp, mnt, pola, manualPert);
  if (trigger !== "pert") {
    document.getElementById("rpp-pertemuan").value = dist.jumlahPertemuan;
  }

  const frek = formatFrekuensiMinggu(jpm, jpp, pola);
  document.getElementById("rpp-frek-label").textContent = frek;

  const estMinggu = (totalJp / jpm).toFixed(1).replace(/\.0$/, "");
  const badgeRincian = document.getElementById("rpp-rincian-pertemuan-badge");
  badgeRincian.textContent = `Rincian: ${dist.ringkasan}`;

  document.getElementById("rpp-waktu-summary").innerHTML =
    `Perhitungan waktu otomatis: <strong>${totalJp} JP × ${mnt} menit = ${dist.totalMenit.toLocaleString("id-ID")} menit</strong> &nbsp;|&nbsp; ${jpm} JP/minggu ÷ ${jpp} JP/pertemuan = <strong>${frek}</strong> &nbsp;|&nbsp; <strong>${dist.jumlahPertemuan} pertemuan (±${estMinggu} minggu)</strong> → ${dist.ringkasan}.`;

  const warn = document.getElementById("rpp-waktu-warning");
  if (dist.maxMenit > 180) {
    warn.innerHTML = `⚠️ <strong>Perhatian:</strong> Durasi per pertemuan terdeteksi hingga <strong>${dist.maxMenit} menit (${dist.maxJp} JP)</strong>. Jika mapel ini sebenarnya hanya 2–3 JP sekali tatap muka, silakan koreksi kolom <strong>JP tiap Pertemuan</strong>.`;
    warn.classList.remove("hidden");
  } else {
    warn.classList.add("hidden");
  }
}

document.getElementById("rpp-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mid = document.getElementById("rpp-mapel-id").value;
  const tpId = document.getElementById("rpp-tp-id").value;
  const m = mapelData.find((x) => x.id === mid);
  const tp = atpData.find((t) => t.id === tpId);
  if (!m || !tp) return showToast("Pilih Mata Pelajaran dan TP terlebih dahulu.", "error");

  const jpm = Math.max(1, Number(document.getElementById("rpp-jp-minggu").value) || 2);
  const jpp = Math.max(1, Number(document.getElementById("rpp-jp-pertemuan").value) || 2);
  const totalJp = Math.max(1, Number(document.getElementById("rpp-total-jp").value) || 6);
  const mnt = Math.max(25, Number(document.getElementById("rpp-menit-jp").value) || 45);
  const pola = document.getElementById("rpp-pola-pertemuan").value.trim();
  const pert = Math.max(1, Number(document.getElementById("rpp-pertemuan").value) || 1);

  const dist = hitungDistribusiPertemuan(totalJp, jpp, mnt, pola, pert);
  const eff = getEffectiveTpJp(tp);

  const btn = document.getElementById("btn-generate-rpp");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun Modul Ajar / RPP (${dist.jumlahPertemuan} Pertemuan)...</span>`;
  if (window.lucide) window.lucide.createIcons();

  try {
    const res = await callAI({
      jenis: "RPP",
      mapel: m.nama_mapel,
      fase: m.fase,
      kelas: m.kelas,
      sekolah: profilData?.nama_sekolah || "",
      namaGuru: currentUser.user_metadata?.nama || currentUser.email,
      tahunAjaran: m.tahun_ajaran || "2026/2027",
      semester: tp.semester || "Ganjil",
      kodeTp: tp.kode_tp || "TP",
      elemen: tp.elemen || "-",
      topik: tp.topik_materi,
      tujuanPembelajaran: tp.tujuan_pembelajaran,
      levelSolo: tp.level_solo || "Relational",
      strategiModel: document.getElementById("rpp-strategi").value.trim(),
      metodePembelajaran: document.getElementById("rpp-metode").value.trim(),
      jpPerMinggu: jpm,
      jpPerPertemuan: jpp,
      frekuensiMinggu: formatFrekuensiMinggu(jpm, jpp, pola),
      polaPertemuan: pola || `Merata ${jpp} JP/pertemuan`,
      menitPerJp: mnt,
      totalJpTp: totalJp,
      jpAtpAsli: eff.atpJp,
      sumberJp: eff.isSynced ? `Prosem (${totalJp} JP)` : `ATP / Input Guru (${totalJp} JP)`,
      jumlahPertemuan: dist.jumlahPertemuan,
      rincianPertemuanTeks: dist.rincianBaris,
      referensiCP: m.isi_cp,
      detail: document.getElementById("rpp-catatan").value.trim(),
    });

    document.getElementById("rpp-output-container").innerHTML = res.result;
    document.getElementById("btn-word-rpp").disabled = false;
    document.getElementById("btn-copy-rpp").disabled = false;
    document.getElementById("btn-to-lkpd").disabled = false;

    const judul = `RPP [${tp.kode_tp || "TP"}] ${tp.topik_materi} (${totalJp} JP / ${dist.jumlahPertemuan} pert)`;
    await savePerangkatDoc(mid, "RPP", judul, res.result);
    renderRppHistory();
    renderDashboard();
    showToast(`RPP selesai dibuat: ${totalJp} JP (${dist.jumlahPertemuan} pertemuan @ ${jpp} JP)!`);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Generate Modul Ajar / RPP Pembelajaran Mendalam</span>`;
    if (window.lucide) window.lucide.createIcons();
  }
});

function renderRppHistory() {
  renderHistoryList("rpp-history-list", "RPP", "rpp-output-container", "btn-word-rpp", ["btn-copy-rpp", "btn-to-lkpd"]);
}

function goToLkpdFromRpp() {
  const mid = document.getElementById("rpp-mapel-id").value;
  switchView("lkpd");
  document.getElementById("lkpd-mapel-id").value = mid;
  onLkpdMapelChange();
  const st = getMapelSettings(mid);
  document.getElementById("lkpd-jp-pertemuan").value = st.jpp;
}

// =====================================================================
// SUBMENU 7: LKPD
// =====================================================================
function onLkpdMapelChange() {
  const mid = document.getElementById("lkpd-mapel-id").value;
  const rppList = perangkatData.filter((d) => d.jenis_dokumen === "RPP" && d.mapel_id === mid);
  document.getElementById("lkpd-rpp-id").innerHTML =
    `<option value="">-- Pilih Arsip RPP (Opsional) --</option>` +
    rppList.map((r) => `<option value="${r.id}">${escapeHTML(r.judul_dokumen)}</option>`).join("");
  const tpList = getAtpByMapel(mid);
  document.getElementById("lkpd-tp-id").innerHTML =
    `<option value="">-- Pilih TP (Opsional) --</option>` +
    tpList.map((t) => `<option value="${t.id}">[${escapeHTML(t.kode_tp || "TP")}] ${escapeHTML(t.topik_materi)}</option>`).join("");
  if (mid) document.getElementById("lkpd-jp-pertemuan").value = getMapelSettings(mid).jpp;
}

function onLkpdRppChange() {
  const rppId = document.getElementById("lkpd-rpp-id").value;
  const rpp = perangkatData.find((d) => d.id === rppId);
  if (rpp) {
    document.getElementById("lkpd-topik").value = `LKPD — ${rpp.judul_dokumen.replace(/^RPP\s*/i, "")}`;
  }
}

document.getElementById("lkpd-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mid = document.getElementById("lkpd-mapel-id").value;
  const m = mapelData.find((x) => x.id === mid);
  if (!m) return showToast("Pilih mapel terlebih dahulu.", "error");
  const st = getMapelSettings(mid);
  const rpp = perangkatData.find((d) => d.id === document.getElementById("lkpd-rpp-id").value);
  const tp = atpData.find((t) => t.id === document.getElementById("lkpd-tp-id").value);
  const btn = document.getElementById("btn-generate-lkpd");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Membuat LKPD...</span>`;
  if (window.lucide) window.lucide.createIcons();

  try {
    const res = await callAI({
      jenis: "LKPD",
      mapel: m.nama_mapel,
      fase: m.fase,
      kelas: m.kelas,
      sekolah: profilData?.nama_sekolah || "",
      namaGuru: currentUser.user_metadata?.nama || currentUser.email,
      topik: document.getElementById("lkpd-topik").value.trim(),
      tujuanPembelajaran: tp?.tujuan_pembelajaran || "-",
      jpPerPertemuan: Number(document.getElementById("lkpd-jp-pertemuan").value) || st.jpp,
      menitPerJp: st.mnt,
      rppKonteks: rpp ? rpp.konten_html.replace(/<[^>]+>/g, " ") : "",
      detail: document.getElementById("lkpd-catatan").value.trim(),
    });
    document.getElementById("lkpd-output-container").innerHTML = res.result;
    document.getElementById("btn-word-lkpd").disabled = false;
    await savePerangkatDoc(mid, "LKPD", document.getElementById("lkpd-topik").value.trim(), res.result);
    renderLkpdHistory();
    renderDashboard();
    showToast("LKPD berhasil dibuat!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i> Buat LKPD`;
    if (window.lucide) window.lucide.createIcons();
  }
});

function renderLkpdHistory() {
  renderHistoryList("lkpd-history-list", "LKPD", "lkpd-output-container", "btn-word-lkpd");
}

// =====================================================================
// SUBMENU 8: ASESMEN & KISI-KISI
// =====================================================================
function onAsesmenMapelChange() {
  const mid = document.getElementById("asesmen-mapel-id").value;
  const list = getAtpByMapel(mid);
  document.getElementById("asesmen-tp-id").innerHTML = list.length
    ? list.map((t) => `<option value="${t.id}">[${escapeHTML(t.kode_tp || "TP")}] ${escapeHTML(t.topik_materi)}</option>`).join("")
    : `<option value="">-- Umum / Tanpa TP --</option>`;
}

document.getElementById("asesmen-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mid = document.getElementById("asesmen-mapel-id").value;
  const m = mapelData.find((x) => x.id === mid);
  if (!m) return showToast("Pilih mapel terlebih dahulu.", "error");
  const tp = atpData.find((t) => t.id === document.getElementById("asesmen-tp-id").value);
  const bentuk = document.getElementById("asesmen-bentuk").value;
  const topik = document.getElementById("asesmen-topik").value.trim() || tp?.topik_materi || m.nama_mapel;

  const btn = document.getElementById("btn-generate-asesmen");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun...</span>`;
  if (window.lucide) window.lucide.createIcons();

  try {
    const res = await callAI({
      jenis: "ASESMEN",
      mapel: m.nama_mapel,
      fase: m.fase,
      kelas: m.kelas,
      sekolah: profilData?.nama_sekolah || "",
      namaGuru: currentUser.user_metadata?.nama || currentUser.email,
      tahunAjaran: m.tahun_ajaran || "2026/2027",
      semester: document.getElementById("asesmen-semester").value,
      topik,
      tujuanPembelajaran: tp?.tujuan_pembelajaran || "-",
      bentukAsesmen: bentuk,
      pendekatanKktp: document.getElementById("asesmen-kktp").value,
      jumlahSoal: Number(document.getElementById("asesmen-jumlah").value) || 10,
      detail: document.getElementById("asesmen-catatan").value.trim(),
    });
    document.getElementById("asesmen-output-container").innerHTML = res.result;
    document.getElementById("btn-word-asesmen").disabled = false;
    await savePerangkatDoc(mid, "ASESMEN", `Asesmen (${bentuk}) — ${topik}`, res.result);
    renderAsesmenHistory();
    renderDashboard();
    showToast("Paket asesmen & kisi-kisi berhasil dibuat!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i> Buat Soal`;
    if (window.lucide) window.lucide.createIcons();
  }
});

function renderAsesmenHistory() {
  renderHistoryList("asesmen-history-list", "ASESMEN", "asesmen-output-container", "btn-word-asesmen");
}

// =====================================================================
// PELAKSANAAN: JURNAL MENGAJAR
// =====================================================================
function populateJurnalTpDropdown() {
  const sel = document.getElementById("jurnal-pilih-tp");
  if (!sel) return;
  sel.innerHTML =
    `<option value="">-- Pilih TP / Materi dari ATP Tersimpan --</option>` +
    atpData
      .map((tp) => {
        const m = mapelData.find((x) => x.id === tp.mapel_id);
        return `<option value="${tp.id}">[${escapeHTML(tp.kode_tp || "TP")}] ${escapeHTML(m?.nama_mapel || "")} — ${escapeHTML(tp.topik_materi)}</option>`;
      })
      .join("");
}

function applyTpToJurnal() {
  const tp = atpData.find((t) => t.id === document.getElementById("jurnal-pilih-tp").value);
  if (!tp) return;
  const m = mapelData.find((x) => x.id === tp.mapel_id);
  if (m) {
    document.getElementById("jurnal-mapel").value = m.nama_mapel;
    document.getElementById("jurnal-kelas").value = m.kelas;
  }
  document.getElementById("jurnal-materi").value = `${tp.kode_tp || "TP"}: ${tp.topik_materi}`;
}

document.getElementById("jurnal-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("jurnal-id").value;
  const mapelName = document.getElementById("jurnal-mapel").value.trim();
  const matchedMapel = mapelData.find((m) => m.nama_mapel.toLowerCase() === mapelName.toLowerCase());
  const payload = {
    user_id: currentUser.id,
    tanggal: document.getElementById("jurnal-tanggal").value,
    jam_ke: document.getElementById("jurnal-jam").value.trim(),
    kelas: document.getElementById("jurnal-kelas").value.trim(),
    mata_pelajaran: mapelName,
    materi: document.getElementById("jurnal-materi").value.trim(),
    kehadiran: document.getElementById("jurnal-kehadiran").value.trim(),
    foto_url: document.getElementById("jurnal-foto-url").value.trim() || null,
    refleksi: document.getElementById("jurnal-refleksi").value.trim() || null,
    mapel_id: matchedMapel?.id || null,
  };

  let res;
  if (id) {
    res = await supabaseClient.from("jurnal_mengajar").update(payload).eq("id", id);
  } else {
    res = await supabaseClient.from("jurnal_mengajar").insert([payload]);
  }
  if (res.error) return showToast(res.error.message, "error");
  resetJurnalForm();
  await fetchJurnal();
  renderJurnalTable();
  renderDashboard();
  showToast(id ? "Jurnal diperbarui." : "Jurnal disimpan.");
});

function getFilteredJurnal() {
  const fb = document.getElementById("filter-bulan").value;
  return fb ? jurnalData.filter((j) => (j.tanggal || "").startsWith(fb)) : jurnalData;
}

function renderJurnalTable() {
  const tbody = document.getElementById("jurnal-tbody");
  const data = getFilteredJurnal();
  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="py-8 text-center text-slate-400">Belum ada data jurnal.</td></tr>`;
    return;
  }
  tbody.innerHTML = data
    .map(
      (j, idx) => `
    <tr class="hover:bg-slate-50 align-top">
      <td class="py-2.5 px-2.5">${idx + 1}</td>
      <td class="py-2.5 px-2.5 whitespace-nowrap">${escapeHTML(j.tanggal)}</td>
      <td class="py-2.5 px-2.5">${escapeHTML(j.jam_ke)}</td>
      <td class="py-2.5 px-2.5 font-semibold text-emerald-700">${escapeHTML(j.kelas)}</td>
      <td class="py-2.5 px-2.5">${escapeHTML(j.mata_pelajaran)}</td>
      <td class="py-2.5 px-2.5">${escapeHTML(j.materi)}</td>
      <td class="py-2.5 px-2.5">${escapeHTML(j.kehadiran)}</td>
      <td class="py-2.5 px-2.5">${j.foto_url ? `<a href="${escapeHTML(j.foto_url)}" target="_blank" rel="noopener" class="text-blue-600 hover:underline font-semibold block">📷 Foto Bukti</a>` : ""}${escapeHTML(j.refleksi || "-")}</td>
      <td class="py-2.5 px-2.5 text-center whitespace-nowrap no-print">
        <button onclick="editJurnal('${j.id}')" class="p-1 text-emerald-600 hover:text-emerald-800"><i data-lucide="pencil" class="w-4 h-4 inline"></i></button>
        <button onclick="deleteJurnal('${j.id}')" class="p-1 text-rose-500 hover:text-rose-700"><i data-lucide="trash-2" class="w-4 h-4 inline"></i></button>
      </td>
    </tr>`
    )
    .join("");
  if (window.lucide) window.lucide.createIcons();
}

function editJurnal(id) {
  const j = jurnalData.find((x) => x.id === id);
  if (!j) return;
  document.getElementById("jurnal-id").value = j.id;
  document.getElementById("jurnal-tanggal").value = j.tanggal;
  document.getElementById("jurnal-jam").value = j.jam_ke;
  document.getElementById("jurnal-kelas").value = j.kelas;
  document.getElementById("jurnal-mapel").value = j.mata_pelajaran;
  document.getElementById("jurnal-materi").value = j.materi;
  document.getElementById("jurnal-kehadiran").value = j.kehadiran;
  document.getElementById("jurnal-foto-url").value = j.foto_url || "";
  document.getElementById("jurnal-refleksi").value = j.refleksi || "";
  document.getElementById("btn-cancel-edit").classList.remove("hidden");
  document.getElementById("btn-save-jurnal").querySelector("span").textContent = "Update Jurnal";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetJurnalForm() {
  document.getElementById("jurnal-form").reset();
  document.getElementById("jurnal-id").value = "";
  setDefaultDates();
  document.getElementById("btn-cancel-edit").classList.add("hidden");
  document.getElementById("btn-save-jurnal").querySelector("span").textContent = "Simpan Jurnal";
}

async function deleteJurnal(id) {
  if (!confirm("Hapus catatan jurnal ini?")) return;
  await supabaseClient.from("jurnal_mengajar").delete().eq("id", id);
  await fetchJurnal();
  renderJurnalTable();
  renderDashboard();
}

function exportToCSV() {
  const data = getFilteredJurnal();
  if (!data.length) return showToast("Tidak ada data untuk diexport.", "warning");
  const csvEsc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const headers = ["No", "Tanggal", "Jam Ke", "Kelas", "Mata Pelajaran", "Materi", "Kehadiran", "Foto Drive", "Refleksi"];
  const rows = data.map((i, idx) => [idx + 1, i.tanggal, i.jam_ke, i.kelas, i.mata_pelajaran, i.materi, i.kehadiran, i.foto_url || "", i.refleksi || ""].map(csvEsc).join(","));
  const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = `Jurnal_Mengajar_${document.getElementById("filter-bulan").value || "Semua"}.csv`;
  a.click();
}

function printLaporanPDF() {
  const kop = profilData?.kop_gambar
    ? `<img src="${profilData.kop_gambar}" style="width:100%;max-height:130px;object-fit:contain;" />`
    : `<h3 style="margin:0;">${escapeHTML(profilData?.nama_sekolah || "")}</h3><p style="margin:0;font-size:11px;">${escapeHTML(profilData?.alamat_sekolah || "")}</p>`;
  document.getElementById("print-kop-container").innerHTML = kop;
  document.getElementById("print-nama-guru").textContent = currentUser.user_metadata?.nama || currentUser.email;
  document.getElementById("print-periode").textContent = document.getElementById("filter-bulan").value || "Semua Periode";
  document.getElementById("print-ttd-kepsek").textContent = profilData?.nama_kepsek || "( ........................... )";
  document.getElementById("print-nip-kepsek").textContent = `NIP. ${profilData?.nip_kepsek || "-"}`;
  document.getElementById("print-ttd-guru").textContent = currentUser.user_metadata?.nama || currentUser.email;
  document.getElementById("print-nip-guru").textContent = `NIP. ${profilData?.nip_guru || "-"}`;
  window.print();
}

// =====================================================================
// PELAKSANAAN: ABSENSI & DATA SISWA
// =====================================================================
document.getElementById("siswa-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id,
    kelas: document.getElementById("siswa-kelas").value.trim(),
    nis: document.getElementById("siswa-nis").value.trim() || null,
    nama_siswa: document.getElementById("siswa-nama").value.trim(),
  };
  const { error } = await supabaseClient.from("data_siswa").insert([payload]);
  if (error) return showToast(error.message, "error");
  document.getElementById("siswa-nama").value = "";
  document.getElementById("siswa-nis").value = "";
  showToast("Siswa ditambahkan.");
  await fetchSiswa();
  renderAbsensiTable();
  renderNilaiTable();
  renderDashboard();
});

async function importBulkSiswa() {
  const kelas = document.getElementById("siswa-kelas").value.trim();
  const raw = document.getElementById("siswa-bulk-text").value;
  const names = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!kelas) return showToast("Isi kolom Kelas terlebih dahulu.", "warning");
  if (!names.length) return showToast("Tempel daftar nama siswa (1 nama per baris).", "warning");
  const rows = names.map((nama_siswa) => ({ user_id: currentUser.id, kelas, nama_siswa }));
  const { error } = await supabaseClient.from("data_siswa").insert(rows);
  if (error) return showToast(error.message, "error");
  document.getElementById("siswa-bulk-text").value = "";
  showToast(`${rows.length} siswa berhasil diimpor ke kelas ${kelas}!`);
  await fetchSiswa();
  renderAbsensiTable();
  renderNilaiTable();
  renderDashboard();
}

async function deleteSiswa(id) {
  if (!confirm("Hapus data siswa ini beserta riwayat absensi & nilai?")) return;
  await supabaseClient.from("data_siswa").delete().eq("id", id);
  await fetchSiswa();
  renderAbsensiTable();
  renderNilaiTable();
  renderDashboard();
}

function renderAbsensiTable() {
  const tbody = document.getElementById("absensi-tbody");
  const fk = document.getElementById("absensi-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  const hadir = list.filter((s) => absensiMap[s.id] === "Hadir").length;
  const tercatat = list.filter((s) => absensiMap[s.id]).length;
  document.getElementById("absensi-ringkas-badge").textContent = tercatat ? `Hadir ${hadir}/${tercatat} (${Math.round((hadir / tercatat) * 100)}%)` : "Belum ada presensi";

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="py-8 text-center text-slate-400">Belum ada data siswa. Tambahkan di panel kiri.</td></tr>`;
    return;
  }
  const statuses = [
    { code: "H", label: "Hadir", on: "bg-emerald-600 text-white border-emerald-600" },
    { code: "S", label: "Sakit", on: "bg-amber-500 text-white border-amber-500" },
    { code: "I", label: "Izin", on: "bg-blue-600 text-white border-blue-600" },
    { code: "A", label: "Alpa", on: "bg-rose-600 text-white border-rose-600" },
  ];
  tbody.innerHTML = list
    .map((s) => {
      const cur = absensiMap[s.id] || "";
      const btns = statuses
        .map((st) => `<button onclick="setAbsensi('${s.id}', '${st.label}')" class="w-8 h-7 rounded-lg border text-[11px] font-bold transition ${cur === st.label ? st.on : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"}">${st.code}</button>`)
        .join(" ");
      return `<tr>
        <td class="py-2 px-3 font-semibold text-emerald-700">${escapeHTML(s.kelas)}</td>
        <td class="py-2 px-3">${escapeHTML(s.nama_siswa)}</td>
        <td class="py-2 px-3 text-center space-x-1">${btns}</td>
        <td class="py-2 px-3 text-center"><button onclick="deleteSiswa('${s.id}')" class="text-slate-400 hover:text-rose-600"><i data-lucide="trash-2" class="w-4 h-4 inline"></i></button></td>
      </tr>`;
    })
    .join("");
  if (window.lucide) window.lucide.createIcons();
}

async function setAbsensi(siswaId, status) {
  const tanggal = document.getElementById("absensi-tanggal").value;
  const { error } = await supabaseClient
    .from("absensi_siswa")
    .upsert({ user_id: currentUser.id, siswa_id: siswaId, tanggal, status }, { onConflict: "siswa_id,tanggal" });
  if (error) return showToast(error.message, "error");
  absensiMap[siswaId] = status;
  await fetchAbsensi();
  renderDashboard();
}

async function markAllHadir() {
  const tanggal = document.getElementById("absensi-tanggal").value;
  const fk = document.getElementById("absensi-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  if (!list.length) return;
  const rows = list.map((s) => ({ user_id: currentUser.id, siswa_id: s.id, tanggal, status: "Hadir" }));
  const { error } = await supabaseClient.from("absensi_siswa").upsert(rows, { onConflict: "siswa_id,tanggal" });
  if (error) return showToast(error.message, "error");
  showToast(`${rows.length} siswa ditandai Hadir.`);
  await fetchAbsensi();
  renderDashboard();
}

// =====================================================================
// EVALUASI: PENGOLAHAN & ANALISIS NILAI AI
// =====================================================================
async function fetchNilai() {
  const mapel = document.getElementById("nilai-mapel").value.trim();
  const { data } = await supabaseClient.from("nilai_siswa").select("*").eq("mata_pelajaran", mapel);
  nilaiMap = {};
  (data || []).forEach((r) => { nilaiMap[r.siswa_id] = r; });
  renderNilaiTable();
}

function renderNilaiTable() {
  const tbody = document.getElementById("nilai-tbody");
  const fk = document.getElementById("nilai-filter-kelas").value;
  const kktp = Number(document.getElementById("nilai-kktp").value) || 75;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="10" class="py-8 text-center text-slate-400">Tambahkan siswa di menu Absensi & Data Siswa.</td></tr>`;
    document.getElementById("nilai-stats-bar").innerHTML = "";
    return;
  }

  let tuntas = 0, remedial = 0, sumAvg = 0, scored = 0;
  tbody.innerHTML = list
    .map((s, idx) => {
      const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
      const avg = (Number(n.nilai_tugas) + Number(n.nilai_uh) + Number(n.nilai_sts) + Number(n.nilai_sas)) / 4;
      if (avg > 0) {
        sumAvg += avg; scored++;
        if (avg >= kktp) tuntas++; else remedial++;
      }
      const badge = avg === 0
        ? `<span class="text-slate-400">-</span>`
        : avg >= kktp
        ? `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">Tuntas</span>`
        : `<span class="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]">Remedial</span>`;
      return `<tr>
        <td class="py-2 px-2">${idx + 1}</td>
        <td class="py-2 px-2 font-semibold text-emerald-700">${escapeHTML(s.kelas)}</td>
        <td class="py-2 px-2">${escapeHTML(s.nama_siswa)}</td>
        <td class="py-2 px-2 text-center"><input type="number" min="0" max="100" id="tgs-${s.id}" value="${n.nilai_tugas}" class="w-14 px-1 py-1 border rounded text-center" /></td>
        <td class="py-2 px-2 text-center"><input type="number" min="0" max="100" id="uh-${s.id}" value="${n.nilai_uh}" class="w-14 px-1 py-1 border rounded text-center" /></td>
        <td class="py-2 px-2 text-center"><input type="number" min="0" max="100" id="sts-${s.id}" value="${n.nilai_sts}" class="w-14 px-1 py-1 border rounded text-center" /></td>
        <td class="py-2 px-2 text-center"><input type="number" min="0" max="100" id="sas-${s.id}" value="${n.nilai_sas}" class="w-14 px-1 py-1 border rounded text-center" /></td>
        <td class="py-2 px-2 text-center font-bold">${avg.toFixed(1)}</td>
        <td class="py-2 px-2 text-center">${badge}</td>
        <td class="py-2 px-2 text-center"><button onclick="saveNilai('${s.id}')" class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">Simpan</button></td>
      </tr>`;
    })
    .join("");

  document.getElementById("nilai-stats-bar").innerHTML = `
    <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">Dinilai: ${scored}/${list.length}</span>
    <span class="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 font-semibold">Rata-rata: ${scored ? (sumAvg / scored).toFixed(1) : "-"}</span>
    <span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-semibold">Tuntas: ${tuntas}</span>
    <span class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 font-semibold">Remedial: ${remedial}</span>
  `;
}

async function saveNilai(siswaId) {
  const mapel = document.getElementById("nilai-mapel").value.trim() || "Umum";
  const payload = {
    user_id: currentUser.id,
    siswa_id: siswaId,
    mata_pelajaran: mapel,
    nilai_tugas: Number(document.getElementById(`tgs-${siswaId}`).value) || 0,
    nilai_uh: Number(document.getElementById(`uh-${siswaId}`).value) || 0,
    nilai_sts: Number(document.getElementById(`sts-${siswaId}`).value) || 0,
    nilai_sas: Number(document.getElementById(`sas-${siswaId}`).value) || 0,
  };
  const { error } = await supabaseClient.from("nilai_siswa").upsert(payload, { onConflict: "siswa_id,mata_pelajaran" });
  if (error) return showToast(error.message, "error");
  showToast("Nilai siswa disimpan.");
  await fetchAllNilaiForDash();
  await fetchNilai();
  renderDashboard();
}

function exportNilaiCSV() {
  const fk = document.getElementById("nilai-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  if (!list.length) return showToast("Tidak ada data nilai.", "warning");
  const headers = ["No", "Kelas", "Nama Siswa", "Tugas", "UH", "STS", "SAS", "Rata-rata"];
  const rows = list.map((s, idx) => {
    const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
    const avg = ((Number(n.nilai_tugas) + Number(n.nilai_uh) + Number(n.nilai_sts) + Number(n.nilai_sas)) / 4).toFixed(1);
    return [idx + 1, `"${s.kelas}"`, `"${s.nama_siswa}"`, n.nilai_tugas, n.nilai_uh, n.nilai_sts, n.nilai_sas, avg].join(",");
  });
  const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = `Leger_Nilai_${fk || "Semua"}.csv`;
  a.click();
}

async function runAnalisisNilaiAI() {
  const fk = document.getElementById("nilai-filter-kelas").value;
  const mapel = document.getElementById("nilai-mapel").value.trim() || "Umum";
  const kktp = Number(document.getElementById("nilai-kktp").value) || 75;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  if (!list.length) return showToast("Belum ada data siswa.", "warning");
  const ringkasanNilai = list
    .map((s) => {
      const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
      const avg = ((Number(n.nilai_tugas) + Number(n.nilai_uh) + Number(n.nilai_sts) + Number(n.nilai_sas)) / 4).toFixed(1);
      return `- ${s.nama_siswa} (${s.kelas}): Tugas=${n.nilai_tugas}, UH=${n.nilai_uh}, STS=${n.nilai_sts}, SAS=${n.nilai_sas}, Rata=${avg}`;
    })
    .join("\n");

  const btn = document.getElementById("btn-analisis-nilai");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i> Menganalisis...`;
  if (window.lucide) window.lucide.createIcons();

  try {
    const refleksi = jurnalData.slice(0, 6).map((j) => `${j.tanggal} (${j.materi}): ${j.refleksi || "-"}`).join("\n");
    const res = await callAI({
      jenis: "ANALISIS_NILAI",
      sekolah: profilData?.nama_sekolah || "",
      mapel,
      kelas: fk || "Semua Kelas",
      kktpNilai: kktp,
      ringkasanNilai,
      detail: refleksi,
    });
    document.getElementById("nilai-ai-output-card").classList.remove("hidden");
    document.getElementById("nilai-ai-output-container").innerHTML = res.result;
    showToast("Analisis hasil belajar AI selesai!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-3.5 h-3.5"></i> Analisis Kuat/Lemah (AI)`;
    if (window.lucide) window.lucide.createIcons();
  }
}

// =====================================================================
// PENGATURAN: PROFIL & KOP SURAT GAMBAR
// =====================================================================
function handleKopImageUpload(input) {
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const maxW = 1200;
      const scale = img.width > maxW ? maxW / img.width : 1;
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      document.getElementById("profil-kop-base64").value = dataUrl;
      renderKopPreview(dataUrl);
      showToast("Gambar kop surat siap disimpan.");
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function renderKopPreview(dataUrl) {
  const box = document.getElementById("profil-kop-preview");
  box.innerHTML = dataUrl
    ? `<img src="${dataUrl}" alt="Preview Kop Surat" class="w-full max-h-40 object-contain border border-slate-200 rounded-lg bg-white p-1" />`
    : `<p class="text-xs text-slate-400">Belum ada gambar kop surat.</p>`;
}

function hapusKopGambar() {
  document.getElementById("profil-kop-base64").value = "";
  renderKopPreview("");
}

document.getElementById("profil-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id,
    nama_sekolah: document.getElementById("profil-nama-sekolah").value.trim(),
    alamat_sekolah: document.getElementById("profil-alamat").value.trim(),
    nip_guru: document.getElementById("profil-nip-guru").value.trim(),
    nama_kepsek: document.getElementById("profil-nama-kepsek").value.trim(),
    nip_kepsek: document.getElementById("profil-nip-kepsek").value.trim(),
    kop_gambar: document.getElementById("profil-kop-base64").value || null,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabaseClient.from("profil_sekolah").upsert(payload, { onConflict: "user_id" });
  if (error) return showToast(error.message, "error");
  await fetchProfil();
  showToast("Profil & Kop Surat berhasil disimpan!");
});

// =====================================================================
// EKSPOR WORD (.DOC) BER-KOP GAMBAR & SALIN TEKS
// =====================================================================
function copyContainerText(containerId) {
  const txt = document.getElementById(containerId).innerText;
  navigator.clipboard.writeText(txt).then(() => showToast("Teks disalin ke clipboard!"));
}

function downloadDocWord(containerId, filePrefix, landscape = false) {
  const html = document.getElementById(containerId).innerHTML;
  exportHtmlAsWord(html, filePrefix, landscape);
}

function exportHtmlAsWord(bodyHtml, filePrefix, landscape = false) {
  const kop = profilData?.kop_gambar
    ? `<div style="text-align:center;margin-bottom:10px;"><img src="${profilData.kop_gambar}" style="width:100%;max-height:135px;object-fit:contain;" /></div>`
    : profilData?.nama_sekolah
    ? `<div style="text-align:center;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:12px;"><h2 style="margin:0;">${escapeHTML(profilData.nama_sekolah)}</h2><p style="margin:2px 0;font-size:10pt;">${escapeHTML(profilData.alamat_sekolah || "")}</p></div>`
    : "";
  const ttd = `<br/><br/><table style="width:100%;border:none;margin-top:24px;">
    <tr>
      <td style="border:none;width:50%;text-align:center;">Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/><u><b>${escapeHTML(profilData?.nama_kepsek || "............................")}</b></u><br/>NIP. ${escapeHTML(profilData?.nip_kepsek || "-")}</td>
      <td style="border:none;width:50%;text-align:center;">${escapeHTML(new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }))}<br/>Guru Mata Pelajaran<br/><br/><br/><br/><u><b>${escapeHTML(currentUser?.user_metadata?.nama || currentUser?.email || "............................")}</b></u><br/>NIP. ${escapeHTML(profilData?.nip_guru || "-")}</td>
    </tr>
  </table>`;
  const pageRule = landscape
    ? "@page Section1 { size: 29.7cm 21cm; mso-page-orientation: landscape; margin: 1.2cm; } div.Section1 { page: Section1; }"
    : "@page Section1 { size: 21cm 29.7cm; margin: 1.8cm; } div.Section1 { page: Section1; }";

  const fullDoc = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><title>${escapeHTML(filePrefix)}</title>
    <style>${pageRule} body{font-family:Calibri,Arial,sans-serif;font-size:10.5pt;color:#000;} table{border-collapse:collapse;width:100%;margin:8px 0;} th,td{border:1px solid #444;padding:5px;vertical-align:top;font-size:9.5pt;} th{background:#e2e8f0;} h3{font-size:13pt;text-transform:uppercase;margin:10px 0 6px;} h4{font-size:11pt;margin:10px 0 4px;}</style></head>
    <body><div class="Section1">${kop}${stripEmbeddedProsemJson(bodyHtml)}${ttd}</div></body></html>`;

  const blob = new Blob(["\ufeff", fullDoc], { type: "application/msword" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${filePrefix.replace(/[^a-zA-Z0-9_-]/g, "_")}_${new Date().toISOString().slice(0, 10)}.doc`;
  a.click();
}

// =====================================================================
// AUTO-LOGIN SESSION CHECK
// =====================================================================
(async function boot() {
  if (window.lucide) window.lucide.createIcons();
  if (SUPABASE_ANON_KEY.includes("TEMPEL_SUPABASE")) return;
  try {
    const { data } = await supabaseClient.auth.getSession();
    if (data?.session?.user) {
      currentUser = data.session.user;
      await initApp();
    }
  } catch (err) {
    console.warn("Session check:", err);
  }
})();

// =========================================================================
// TAHAP 7 GABUNGAN (3A + 3B + 3C): LKPD & ASESMEN (EXAMVIEW)
// Cukup tempel 1 blok ini di bagian paling bawah app.js
// =========================================================================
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

function populateTahap7Dropdowns() {
  const list = typeof mapelList !== "undefined" && Array.isArray(mapelList) ? mapelList : [];
  ["lkpd-mapel-id", "asesmen-mapel-id"].forEach((id) => {
    const sel = document.getElementById(id);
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
    if (prevVal && list.some((m) => String(m.id) === String(prevVal))) {
      sel.value = prevVal;
    }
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
    selectedVal === "ALL_TP"
      ? filteredTPs
      : filteredTPs.filter((t) => String(t.id) === String(selectedVal));
  if (!chosen.length) return `Pilih TP pada dropdown di atas.${extraInfo}`;

  const badges = chosen
    .map((t) => `<span class="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold mr-1 mb-1">[${escapeHTML(t.kode_tp || "TP")}] ${escapeHTML(t.topik_materi || "-")}</span>`)
    .join("");
  return `<p class="font-semibold text-slate-700 mb-1">Cakupan aktif (${chosen.length} TP • ${escapeHTML(semLabel)}):</p><div>${badges}</div>${extraInfo}`;
}

// ---------- SUBMENU 7: LKPD ----------
async function onSelectLKPDMapel() {
  const mapelId = document.getElementById("lkpd-mapel-id")?.value;
  if (!mapelId) {
    lkpdAtpList = [];
    const prev = document.getElementById("lkpd-tp-preview");
    if (prev) prev.textContent = "Pilih mata pelajaran dan semester untuk melihat daftar TP.";
    return;
  }
  const { data } = await supabaseClient
    .from("atp_tp")
    .select("*")
    .eq("mapel_id", mapelId)
    .order("urutan", { ascending: true });
  lkpdAtpList = data || [];
  onChangeLKPDSemester();

  const docs = typeof dokumenList !== "undefined" && Array.isArray(dokumenList) ? dokumenList : [];
  const savedDoc = docs.find((d) => String(d.mapel_id) === String(mapelId) && d.jenis_dokumen === "LKPD");
  const out = document.getElementById("lkpd-output");
  if (savedDoc) {
    if (out) out.innerHTML = savedDoc.konten_html;
    if (document.getElementById("btn-word-lkpd")) document.getElementById("btn-word-lkpd").disabled = false;
    if (document.getElementById("btn-copy-lkpd")) document.getElementById("btn-copy-lkpd").disabled = false;
  } else {
    if (out) out.innerHTML = `<p class="text-slate-400 text-center py-12 text-xs">Belum ada LKPD tersimpan untuk mapel ini. Klik <strong>Proses LKPD Sekarang</strong>.</p>`;
    if (document.getElementById("btn-word-lkpd")) document.getElementById("btn-word-lkpd").disabled = true;
    if (document.getElementById("btn-copy-lkpd")) document.getElementById("btn-copy-lkpd").disabled = true;
  }
}

function onChangeLKPDSemester() {
  const sem = document.getElementById("lkpd-semester")?.value || "Ganjil";
  const filtered = getFilteredTPBySemester(lkpdAtpList, sem);
  const sel = document.getElementById("lkpd-tp-select");
  if (sel) sel.innerHTML = buildTPOptionsHTML(filtered, sem);
  onChangeLKPDTP();
}

function onChangeLKPDTP() {
  const mapelId = document.getElementById("lkpd-mapel-id")?.value;
  const sem = document.getElementById("lkpd-semester")?.value || "Ganjil";
  const tpVal = document.getElementById("lkpd-tp-select")?.value || "ALL_TP";
  const filtered = getFilteredTPBySemester(lkpdAtpList, sem);
  const docs = typeof dokumenList !== "undefined" && Array.isArray(dokumenList) ? dokumenList : [];
  const hasRPP = docs.some((d) => String(d.mapel_id) === String(mapelId) && d.jenis_dokumen === "RPP");
  const infoRPP = hasRPP ? `<p class="text-[11px] text-emerald-700 mt-1">✓ RPP/PPM tersimpan ditemukan — otomatis dijadikan acuan keselarasan.</p>` : "";
  const prev = document.getElementById("lkpd-tp-preview");
  if (prev) prev.innerHTML = renderTPPreviewHTML(filtered, tpVal, sem, infoRPP);

  const chosen = tpVal === "ALL_TP" ? filtered : filtered.filter((t) => String(t.id) === String(tpVal));
  const totalJP = chosen.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const alokasiInput = document.getElementById("lkpd-alokasi");
  if (alokasiInput && totalJP > 0 && !alokasiInput.value.trim()) {
    alokasiInput.placeholder = `Otomatis: ${totalJP} JP (atau ketik manual)`;
  }
}

document.getElementById("lkpd-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = document.getElementById("lkpd-mapel-id").value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");

  const semester = document.getElementById("lkpd-semester").value;
  const tpVal = document.getElementById("lkpd-tp-select").value;
  const filtered = getFilteredTPBySemester(lkpdAtpList, semester);
  const chosenTPs = tpVal === "ALL_TP" ? filtered : filtered.filter((t) => String(t.id) === String(tpVal));
  const docs = typeof dokumenList !== "undefined" && Array.isArray(dokumenList) ? dokumenList : [];
  const rppDoc = docs.find((d) => String(d.mapel_id) === String(mapelId) && d.jenis_dokumen === "RPP");
  const rppPlain = rppDoc ? rppDoc.konten_html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 3500) : "";
  const totalJP = chosenTPs.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const alokasiWaktu = document.getElementById("lkpd-alokasi").value.trim() || (totalJP > 0 ? `${totalJP} JP` : "");

  const btn = document.getElementById("btn-generate-lkpd");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun LKPD...</span>`;
  if (window.lucide) lucide.createIcons();

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "LKPD",
        mapel: mapelObj.nama_mapel,
        kelas: mapelObj.kelas,
        fase: mapelObj.fase,
        jpPerMinggu: mapelObj.jp_per_minggu,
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
        detail: document.getElementById("lkpd-catatan").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal menyusun LKPD.");

    document.getElementById("lkpd-output").innerHTML = data.result;
    document.getElementById("btn-word-lkpd").disabled = false;
    document.getElementById("btn-copy-lkpd").disabled = false;

    const labelCakupan = tpVal === "ALL_TP" ? `All TP (${semester})` : (chosenTPs[0]?.kode_tp || "TP");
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
    if (window.lucide) lucide.createIcons();
  }
});

async function copyLKPDText() {
  const txt = document.getElementById("lkpd-output")?.innerText?.trim();
  if (!txt) return showToast("Belum ada isi LKPD untuk disalin.", "error");
  try {
    await navigator.clipboard.writeText(txt);
    showToast("Isi LKPD disalin ke clipboard!");
  } catch {
    showToast("Gagal menyalin otomatis. Silakan blok teks & tekan Ctrl+C.", "error");
  }
}

// ---------- SUBMENU 8: ASESMEN (KISI-KISI, KARTU SOAL & EXAMVIEW) ----------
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
    const el = document.getElementById(id);
    if (el) el.disabled = !enabled;
  });
}

function switchAsesmenTab(tab) {
  asesmenActiveTab = tab;
  ["all", "kisi", "kartu", "naskah"].forEach((t) => {
    const btn = document.getElementById(`asesmen-tab-${t}`);
    if (!btn) return;
    btn.className = t === tab
      ? "px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white"
      : "px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200";
  });

  const out = document.getElementById("asesmen-output");
  if (!out || !currentAsesmenBundle.fullHtml) return;

  if (tab === "kisi") {
    out.innerHTML = currentAsesmenBundle.kisiHtml;
  } else if (tab === "kartu") {
    out.innerHTML = currentAsesmenBundle.kartuHtml || "<p class='text-slate-400 text-xs p-4'>Kartu soal belum tersedia.</p>";
  } else if (tab === "naskah") {
    out.innerHTML = currentAsesmenBundle.naskahHtml || "<p class='text-slate-400 text-xs p-4'>Naskah soal belum tersedia.</p>";
  } else {
    const tmp = document.createElement("div");
    tmp.innerHTML = currentAsesmenBundle.fullHtml;
    tmp.querySelectorAll(".examview-hidden-raw").forEach((el) => el.remove());
    out.innerHTML = tmp.innerHTML;
  }
}

async function onSelectAsesmenMapel() {
  const mapelId = document.getElementById("asesmen-mapel-id")?.value;
  if (!mapelId) {
    asesmenAtpList = [];
    const prev = document.getElementById("asesmen-tp-preview");
    if (prev) prev.textContent = "Pilih mata pelajaran dan semester untuk melihat daftar TP.";
    return;
  }
  const { data } = await supabaseClient
    .from("atp_tp")
    .select("*")
    .eq("mapel_id", mapelId)
    .order("urutan", { ascending: true });
  asesmenAtpList = data || [];
  onChangeAsesmenSemester();

  const docs = typeof dokumenList !== "undefined" && Array.isArray(dokumenList) ? dokumenList : [];
  const savedDoc = docs.find((d) => String(d.mapel_id) === String(mapelId) && d.jenis_dokumen === "ASESMEN");
  if (savedDoc) {
    hydrateAsesmenBundleFromHtml(savedDoc.konten_html);
    switchAsesmenTab(asesmenActiveTab);
    setAsesmenButtonsEnabled(true);
  } else {
    currentAsesmenBundle = { fullHtml: "", kisiHtml: "", kartuHtml: "", naskahHtml: "", examviewTxt: "" };
    const out = document.getElementById("asesmen-output");
    if (out) out.innerHTML = `<p class="text-slate-400 text-center py-12 text-xs">Belum ada asesmen tersimpan untuk mapel ini. Klik <strong>Generate Kisi-Kisi, Kartu & Naskah Soal</strong>.</p>`;
    setAsesmenButtonsEnabled(false);
  }
}

function onChangeAsesmenSemester() {
  const sem = document.getElementById("asesmen-semester")?.value || "Ganjil";
  const filtered = getFilteredTPBySemester(asesmenAtpList, sem);
  const sel = document.getElementById("asesmen-tp-select");
  if (sel) sel.innerHTML = buildTPOptionsHTML(filtered, sem);
  onChangeAsesmenTP();
}

function onChangeAsesmenTP() {
  const sem = document.getElementById("asesmen-semester")?.value || "Ganjil";
  const tpVal = document.getElementById("asesmen-tp-select")?.value || "ALL_TP";
  const filtered = getFilteredTPBySemester(asesmenAtpList, sem);
  const prev = document.getElementById("asesmen-tp-preview");
  if (prev) prev.innerHTML = renderTPPreviewHTML(filtered, tpVal, sem);
}

document.getElementById("asesmen-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = document.getElementById("asesmen-mapel-id").value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");

  const semester = document.getElementById("asesmen-semester").value;
  const tpVal = document.getElementById("asesmen-tp-select").value;
  const filtered = getFilteredTPBySemester(asesmenAtpList, semester);
  const chosenTPs = tpVal === "ALL_TP" ? filtered : filtered.filter((t) => String(t.id) === String(tpVal));
  const jenisAsesmen = document.getElementById("asesmen-jenis").value;
  const pgRaw = document.getElementById("asesmen-jumlah-pg").value;
  const uraianRaw = document.getElementById("asesmen-jumlah-uraian").value;
  const jumlahPG = pgRaw === "" ? 0 : Math.max(0, Number(pgRaw) || 0);
  const jumlahUraian = uraianRaw === "" ? 0 : Math.max(0, Number(uraianRaw) || 0);
  const detail = document.getElementById("asesmen-catatan").value.trim();

  if (jumlahPG === 0 && jumlahUraian === 0 && !detail) {
    return showToast("Isi jumlah soal PG/Uraian atau tuliskan jenis soal pada Catatan Opsional.", "error");
  }

  const btn = document.getElementById("btn-generate-asesmen");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun Paket Asesmen...</span>`;
  if (window.lucide) lucide.createIcons();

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
        tingkatKesulitan: document.getElementById("asesmen-kesulitan").value,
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
      fullHtml: data.result,
      kisiHtml: data.kisi_html || "",
      kartuHtml: data.kartu_html || "",
      naskahHtml: data.naskah_html || "",
      examviewTxt: data.examview_txt || "",
    };

    switchAsesmenTab("all");
    setAsesmenButtonsEnabled(true);

    const labelCakupan = tpVal === "ALL_TP" ? `All TP (${semester})` : (chosenTPs[0]?.kode_tp || "TP");
    await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id,
      mapel_id: mapelId,
      jenis_dokumen: "ASESMEN",
      judul_dokumen: `Asesmen ${jenisAsesmen} ${mapelObj.nama_mapel} - ${labelCakupan}`,
      konten_html: data.result,
    }]);
    await refreshPlanningProgress();
    showToast(`Berhasil menyusun ${data.total_soal || ""} soal (Kisi-Kisi, Kartu & Naskah ExamView)!`);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Generate Kisi-Kisi, Kartu &amp; Naskah Soal</span>`;
    if (window.lucide) lucide.createIcons();
  }
});

async function copyAsesmenExamView() {
  if (!currentAsesmenBundle.examviewTxt) {
    return showToast("Belum ada naskah soal untuk disalin.", "error");
  }
  try {
    await navigator.clipboard.writeText(currentAsesmenBundle.examviewTxt);
    showToast("Naskah soal format ExamView berhasil disalin!");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = currentAsesmenBundle.examviewTxt;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    showToast("Naskah soal format ExamView berhasil disalin!");
  }
}

function downloadAsesmenExamViewTxt() {
  if (!currentAsesmenBundle.examviewTxt) {
    return showToast("Belum ada naskah soal untuk diunduh.", "error");
  }
  const mapelId = document.getElementById("asesmen-mapel-id")?.value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  const sem = document.getElementById("asesmen-semester")?.value || "Ganjil";
  const safeName = (mapelObj?.nama_mapel || "Asesmen").replace(/\s+/g, "_");
  const blob = new Blob([currentAsesmenBundle.examviewTxt], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Naskah_ExamView_${safeName}_${sem}.txt`;
  a.click();
}

function downloadAsesmenWord() {
  if (!currentAsesmenBundle.fullHtml) {
    return showToast("Belum ada paket asesmen untuk diunduh.", "error");
  }
  const tmp = document.createElement("div");
  tmp.innerHTML = currentAsesmenBundle.fullHtml;
  tmp.querySelectorAll(".examview-hidden-raw").forEach((el) => el.remove());

  const mapelId = document.getElementById("asesmen-mapel-id")?.value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  const safeName = (mapelObj?.nama_mapel || "Asesmen").replace(/\s+/g, "_");

  const fullHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><style>
      @page { size: A4 portrait; margin: 1.5cm; }
      body{font-family:'Times New Roman',serif;font-size:10.5pt;line-height:1.35}
      table{width:100%;border-collapse:collapse;margin:8px 0}
      th,td{border:1px solid #000;padding:4px 5px;vertical-align:top;font-size:9pt}
      th{background:#e2e8f0;font-weight:bold}
    </style></head>
    <body>${buildKopHTML()}${tmp.innerHTML}${buildSignatureHTML()}</body></html>`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", fullHtml], { type: "application/msword" }));
  link.download = `Asesmen_Lengkap_${safeName}.doc`;
  link.click();
}

// ---------- PENGHUBUNG OTOMATIS KE syncMapelDropdowns & switchView (3A + 3B) ----------
if (typeof window.syncMapelDropdowns === "function") {
  const _origSyncMapelDropdowns = window.syncMapelDropdowns;
  window.syncMapelDropdowns = function (...args) {
    const res = _origSyncMapelDropdowns.apply(this, args);
    populateTahap7Dropdowns();
    if (document.getElementById("lkpd-mapel-id")?.value) onSelectLKPDMapel();
    if (document.getElementById("asesmen-mapel-id")?.value) onSelectAsesmenMapel();
    return res;
  };
}

if (typeof window.switchView === "function") {
  const _origSwitchView = window.switchView;
  window.switchView = function (viewName, ...args) {
    const res = _origSwitchView.apply(this, [viewName, ...args]);
    if (viewName === "lkpd") {
      populateTahap7Dropdowns();
      if (document.getElementById("lkpd-mapel-id")?.value) onSelectLKPDMapel();
    }
    if (viewName === "asesmen") {
      populateTahap7Dropdowns();
      if (document.getElementById("asesmen-mapel-id")?.value) onSelectAsesmenMapel();
    }
    return res;
  };
}

populateTahap7Dropdowns();
