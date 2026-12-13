// =========================================================================
// KONFIGURASI SUPABASE (GANTI DENGAN URL & ANON KEY MILIK PAK EL)
// =========================================================================
const SUPABASE_URL = "https://rvcqszgjcyvftuxuirsl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ2Y3FzemdqY3l2ZnR1eHVpcnNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NjUyMzksImV4cCI6MjExMjA0MTIzOX0.7z7VrwMd0VvBGtVG-UA4zC4yN0i7f0_4nzrC-jMRiPk";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let authMode = "login";
let activeViewName = "mapel";
let profilData = null;
let mapelList = [];
let kaldikList = [];
let jadwalList = [];
let dokumenList = [];
let totalAtpSaved = 0;
let atpList = [];
let protaAtpList = [];
let jurnalData = [];
let siswaData = [];
let absensiMap = {};
let nilaiMap = {};

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

function showToast(msg, type = "success") {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = `fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-white text-xs font-semibold ${type === "error" ? "bg-red-600" : "bg-emerald-700"}`;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3500);
}

function escapeHTML(str) {
  if (!str) return "";
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// =========================================================================
// PROGRESS TRACKER (KOTAK HIJAU OTOMATIS 1 -> 8)
// =========================================================================
async function refreshPlanningProgress() {
  const [{ data: docs, error: docErr }, { count: atpCount, error: atpErr }] = await Promise.all([
    supabaseClient.from("dokumen_perangkat").select("id, mapel_id, jenis_dokumen, judul_dokumen, konten_html, created_at").order("created_at", { ascending: false }),
    supabaseClient.from("atp_tp").select("id", { count: "exact", head: true }),
  ]);
  if (docErr) console.error("Error dokumen_perangkat:", docErr.message);
  if (atpErr) console.error("Error atp_tp:", atpErr.message);
  dokumenList = docs || [];
  totalAtpSaved = atpCount || 0;
  updateProgressTracker();
}

function updateProgressTracker() {
  const steps = [
    { num: 1, key: "mapel", short: "Mapel & CP", done: mapelList.length > 0 },
    { num: 2, key: "jadwal", short: "Kaldik & Jadwal", done: kaldikList.length > 0 || jadwalList.length > 0 },
    { num: 3, key: "rpe", short: "RPE", done: dokumenList.some((d) => d.jenis_dokumen === "RPE") },
    { num: 4, key: "atp", short: "ATP", done: totalAtpSaved > 0 },
    { num: 5, key: "protapromes", short: "Prota & Promes", done: dokumenList.some((d) => d.jenis_dokumen === "PROTA_PROMES") },
    { num: 6, key: "rpp", short: "Modul / RPP", done: dokumenList.some((d) => d.jenis_dokumen === "RPP") },
    { num: 7, key: "lkpd", short: "LKPD", done: dokumenList.some((d) => d.jenis_dokumen === "LKPD") },
    { num: 8, key: "asesmen", short: "Asesmen", done: dokumenList.some((d) => d.jenis_dokumen === "ASESMEN") },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const sideBadge = document.getElementById("sidebar-progress-badge");
  const topText = document.getElementById("top-progress-text");
  if (sideBadge) sideBadge.textContent = `${completedCount}/8`;
  if (topText) topText.textContent = `Progres: ${completedCount} / 8 Tahap Selesai`;

  steps.forEach((st) => {
    const badge = document.getElementById(`badge-step-${st.num}`);
    if (!badge) return;
    if (st.done) {
      badge.className = "step-badge w-5 h-5 rounded-md bg-emerald-600 text-white text-[11px] flex items-center justify-center font-bold shrink-0 shadow-xs";
      badge.textContent = "✓";
    } else if (activeViewName === st.key) {
      badge.className = "step-badge w-5 h-5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-400 text-[11px] flex items-center justify-center font-bold shrink-0";
      badge.textContent = String(st.num);
    } else {
      badge.className = "step-badge w-5 h-5 rounded-md bg-slate-200 text-slate-700 text-[11px] flex items-center justify-center font-bold shrink-0";
      badge.textContent = String(st.num);
    }
  });

  const stepperBar = document.getElementById("top-stepper-bar");
  if (stepperBar) {
    stepperBar.innerHTML = steps.map((st) => {
      const isCurrent = activeViewName === st.key;
      const cardClass = st.done
        ? "bg-emerald-50 border-emerald-400 text-emerald-900"
        : isCurrent
        ? "bg-amber-50 border-amber-400 text-amber-900"
        : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100";
      const pillClass = st.done
        ? "bg-emerald-600 text-white"
        : isCurrent
        ? "bg-amber-500 text-white"
        : "bg-slate-200 text-slate-700";

      return `
        <button type="button" onclick="switchView('${st.key}')" class="p-2 rounded-xl border text-left transition flex items-center gap-2 ${cardClass} ${isCurrent ? "ring-2 ring-emerald-500/30" : ""}">
          <span class="w-5 h-5 rounded-md ${pillClass} text-[10px] font-bold flex items-center justify-center shrink-0">${st.done ? "✓" : st.num}</span>
          <div class="min-w-0">
            <p class="text-[11px] font-bold truncate">${st.short}</p>
            <p class="text-[9px] opacity-75">${st.done ? "Tersimpan" : isCurrent ? "Sedang dibuka" : "Belum diisi"}</p>
          </div>
        </button>
      `;
    }).join("");
  }
}

// =========================================================================
// AUTH & NAVIGASI
// =========================================================================
function switchAuthMode(mode) {
  authMode = mode;
  document.getElementById("nama-field").classList.toggle("hidden", mode === "login");
  document.getElementById("auth-submit-btn").textContent = mode === "login" ? "Masuk ke Dasbor" : "Daftar Akun Baru";
  document.getElementById("tab-login").className = mode === "login"
    ? "py-2 text-xs font-semibold rounded-lg bg-white text-emerald-700 shadow-sm"
    : "py-2 text-xs font-semibold rounded-lg text-slate-600";
  document.getElementById("tab-register").className = mode === "register"
    ? "py-2 text-xs font-semibold rounded-lg bg-white text-emerald-700 shadow-sm"
    : "py-2 text-xs font-semibold rounded-lg text-slate-600";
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
    const today = new Date().toISOString().split("T")[0];
    document.getElementById("jurnal-tanggal").value = today;
    document.getElementById("absensi-tanggal").value = today;
    await Promise.all([fetchProfil(), fetchMapel(), fetchKaldik(), fetchJadwal(), fetchJurnal(), fetchSiswa(), refreshPlanningProgress()]);
    await Promise.all([fetchAbsensi(), fetchNilai()]);
    lucide.createIcons();
  } else {
    currentUser = null;
    document.getElementById("auth-section").classList.remove("hidden");
    document.getElementById("app-section").classList.add("hidden");
    lucide.createIcons();
  }
});

async function handleLogout() {
  await supabaseClient.auth.signOut();
}

function toggleSidebar() {
  document.getElementById("sidebar").classList.toggle("-translate-x-full");
  document.getElementById("sidebar-backdrop").classList.toggle("hidden");
}

function switchView(viewName) {
  activeViewName = viewName;
  document.querySelectorAll(".view-section").forEach((el) => el.classList.add("hidden"));
  document.getElementById(`view-${viewName}`)?.classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.className = "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50";
  });
  const active = document.getElementById(`nav-${viewName}`);
  if (active) active.className = "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700";

  if (viewName === "atp" && document.getElementById("atp-mapel-id").value) {
    onSelectATPMapel();
  }
  if (viewName === "protapromes" && document.getElementById("prota-mapel-id").value) {
    onSelectProtaMapel();
  }

  updateProgressTracker();
  if (window.innerWidth < 1024) {
    document.getElementById("sidebar").classList.add("-translate-x-full");
    document.getElementById("sidebar-backdrop").classList.add("hidden");
  }
  lucide.createIcons();
}

// =========================================================================
// PROFIL & KOP SURAT GAMBAR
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
    document.getElementById("user-school-display").textContent = data.nama_sekolah || "Atur Profil Sekolah";
    if (data.kop_gambar) {
      document.getElementById("kop-preview-box").innerHTML = `<img src="${data.kop_gambar}" alt="Kop Surat" class="max-h-28 mx-auto object-contain" />`;
    }
  }
}

function handleKopUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const maxW = 1100;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const compressed = canvas.toDataURL("image/png", 0.85);
      profilData = { ...(profilData || {}), kop_gambar: compressed };
      document.getElementById("kop-preview-box").innerHTML = `<img src="${compressed}" alt="Kop Surat" class="max-h-28 mx-auto object-contain" />`;
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

document.getElementById("profil-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id,
    nama_sekolah: document.getElementById("prof-sekolah").value.trim(),
    alamat_sekolah: document.getElementById("prof-alamat").value.trim(),
    nip_guru: document.getElementById("prof-nip-guru").value.trim(),
    nama_kepsek: document.getElementById("prof-kepsek").value.trim(),
    nip_kepsek: document.getElementById("prof-nip-kepsek").value.trim(),
    kop_gambar: profilData?.kop_gambar || null,
  };
  const { error } = await supabaseClient.from("profil_sekolah").upsert(payload);
  if (error) return showToast(error.message, "error");
  showToast("Profil & Kop Surat berhasil disimpan!");
  fetchProfil();
});

// =========================================================================
// SUBMENU 1: MATA PELAJARAN & DOKUMEN CP
// =========================================================================
async function fetchMapel() {
  const { data, error } = await supabaseClient.from("mata_pelajaran").select("*").order("created_at", { ascending: true });
  if (error) {
    showToast("Gagal memuat data mapel: " + error.message, "error");
  }
  mapelList = data || [];
  renderMapelGrid();
  syncMapelDropdowns();
  updateProgressTracker();
}

function syncMapelDropdowns() {
  const opts = `<option value="">-- Pilih Mata Pelajaran --</option>` +
    mapelList.map((m) => `<option value="${m.id}">${escapeHTML(m.nama_mapel)} (${escapeHTML(m.fase)} • ${escapeHTML(m.kelas)})</option>`).join("");
  ["jadwal-mapel-id", "rpe-mapel-id", "atp-mapel-id", "prota-mapel-id"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      const prev = el.value;
      el.innerHTML = opts;
      if (prev && mapelList.some((m) => m.id === prev)) {
        el.value = prev;
      } else if (mapelList.length === 1) {
        el.value = mapelList[0].id;
      }
    }
  });
  if (document.getElementById("atp-mapel-id")?.value) onSelectATPMapel();
  if (document.getElementById("prota-mapel-id")?.value) onSelectProtaMapel();
}

function renderMapelGrid() {
  const grid = document.getElementById("mapel-grid");
  if (!mapelList.length) {
    grid.innerHTML = `<div class="col-span-full bg-white p-8 rounded-2xl border border-dashed border-slate-300 text-center text-sm text-slate-400">Belum ada mata pelajaran untuk akun ini. Klik <strong>+ Tambah Mapel</strong> di kanan atas.</div>`;
    return;
  }
  grid.innerHTML = mapelList.map((m) => `
    <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-3">
      <div class="space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">${escapeHTML(m.fase)} • ${escapeHTML(m.jp_per_minggu)} JP/Minggu</span>
            <h3 class="text-base font-bold text-slate-900 mt-1">${escapeHTML(m.nama_mapel)}</h3>
            <p class="text-xs text-slate-500">Kelas: ${escapeHTML(m.kelas)} &bull; TA ${escapeHTML(m.tahun_ajaran || "2026/2027")}</p>
          </div>
          <div class="flex items-center gap-1">
            <button onclick="openMapelModal('${m.id}')" title="Edit Mapel" class="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50"><i data-lucide="pencil" class="w-4 h-4"></i></button>
            <button onclick="deleteMapel('${m.id}')" title="Hapus Mapel" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>
        </div>
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-600 space-y-1">
          <p class="font-semibold text-slate-700 flex items-center gap-1"><i data-lucide="file-text" class="w-3.5 h-3.5 text-emerald-600"></i> ${escapeHTML(m.nama_file_cp || "Teks CP Tersimpan")}</p>
          <p class="line-clamp-3 text-[11px] text-slate-500">${escapeHTML(m.isi_cp)}</p>
        </div>
      </div>
    </div>
  `).join("");
  lucide.createIcons();
}

function openMapelModal(id = null) {
  document.getElementById("mapel-form").reset();
  document.getElementById("mapel-id").value = "";
  document.getElementById("mapel-nama-file").value = "";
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

function closeMapelModal() {
  document.getElementById("mapel-modal").classList.add("hidden");
}

async function extractTextFromFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".txt")) {
    return await file.text();
  } else if (name.endsWith(".docx") && window.mammoth) {
    const arrayBuffer = await file.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer });
    return res.value;
  } else if (name.endsWith(".pdf") && window.pdfjsLib) {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let text = "";
    const maxPages = Math.min(pdf.numPages, 35);
    for (let i = 1; i <= maxPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      text += content.items.map((item) => item.str).join(" ") + "\n";
    }
    return text;
  }
  return "";
}

async function handleCPFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  showToast("Membaca dokumen CP...");
  const text = await extractTextFromFile(file);
  if (text.trim()) {
    document.getElementById("mapel-nama-file").value = file.name;
    document.getElementById("mapel-isi-cp").value = text.trim();
    showToast("Teks CP berhasil diekstrak!");
  } else {
    showToast("Gagal membaca isi file. Silakan tempel teks CP manual.", "error");
  }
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
  closeMapelModal();
  showToast("Mata pelajaran & CP berhasil disimpan!");
  fetchMapel();
});

async function deleteMapel(id) {
  if (!confirm("Hapus mata pelajaran ini beserta data terkait?")) return;
  const { error } = await supabaseClient.from("mata_pelajaran").delete().eq("id", id);
  if (error) return showToast(error.message, "error");
  showToast("Mata pelajaran dihapus.");
  fetchMapel();
}

// =========================================================================
// SUBMENU 2: KALDIK & JADWAL GURU
// =========================================================================
async function fetchKaldik() {
  const { data } = await supabaseClient.from("dokumen_kaldik").select("*").order("created_at", { ascending: false });
  kaldikList = data || [];
  const listEl = document.getElementById("kaldik-list");
  const kaldikOpts = `<option value="">-- Otomatis / Kaldik Standar --</option>` +
    kaldikList.map((k) => `<option value="${k.id}">${escapeHTML(k.nama_kaldik)} (${escapeHTML(k.semester || "")})</option>`).join("");
  document.getElementById("rpe-kaldik-id").innerHTML = kaldikOpts;
  document.getElementById("prota-kaldik-id").innerHTML = kaldikOpts;

  if (!kaldikList.length) {
    listEl.innerHTML = `<p class="text-slate-400">Belum ada dokumen kaldik tersimpan.</p>`;
  } else {
    listEl.innerHTML = kaldikList.map((k) => `
      <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
        <a href="${escapeHTML(k.link_drive)}" target="_blank" rel="noopener" class="font-semibold text-blue-700 hover:underline truncate pr-2">
          🔗 ${escapeHTML(k.nama_kaldik)} (${escapeHTML(k.tahun_ajaran || "")})
        </a>
        <button onclick="deleteKaldik('${k.id}')" class="text-slate-400 hover:text-red-600"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
      </div>
    `).join("");
  }
  updateProgressTracker();
  lucide.createIcons();
}

async function handleKaldikFileRead(e) {
  const file = e.target.files[0];
  if (!file) return;
  const text = await extractTextFromFile(file);
  if (text.trim()) {
    document.getElementById("kaldik-catatan").value = text.trim().slice(0, 4000);
    showToast("Teks Kaldik berhasil dibaca untuk AI!");
  }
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
  document.getElementById("kaldik-form").reset();
  showToast("Dokumen Kaldik tersimpan!");
  fetchKaldik();
});

async function deleteKaldik(id) {
  if (!confirm("Hapus link Kaldik ini?")) return;
  await supabaseClient.from("dokumen_kaldik").delete().eq("id", id);
  fetchKaldik();
}

async function fetchJadwal() {
  const { data } = await supabaseClient.from("jadwal_guru").select("*").order("created_at", { ascending: true });
  jadwalList = data || [];
  const totalJP = jadwalList.reduce((acc, j) => acc + (Number(j.jumlah_jam) || 0), 0);
  document.getElementById("jadwal-total-jp").textContent = `Total: ${totalJP} JP`;
  const listEl = document.getElementById("jadwal-list");
  if (!jadwalList.length) {
    listEl.innerHTML = `<p class="text-slate-400">Belum ada jadwal mengajar.</p>`;
  } else {
    listEl.innerHTML = jadwalList.map((j) => `
      <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
        <div>
          <p class="font-bold text-slate-800">${escapeHTML(j.hari)} (Jam ${escapeHTML(j.jam_ke)}) • ${escapeHTML(j.jumlah_jam)} JP</p>
          <p class="text-[11px] text-slate-500">${escapeHTML(j.nama_mapel)} — Kelas ${escapeHTML(j.kelas)}</p>
        </div>
        <button onclick="deleteJadwal('${j.id}')" class="text-slate-400 hover:text-red-600"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
      </div>
    `).join("");
  }
  updateProgressTracker();
  lucide.createIcons();
}

document.getElementById("jadwal-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = document.getElementById("jadwal-mapel-id").value;
  const mapelObj = mapelList.find((m) => m.id === mapelId);
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");
  const payload = {
    user_id: currentUser.id,
    mapel_id: mapelId,
    nama_mapel: mapelObj.nama_mapel,
    kelas: document.getElementById("jadwal-kelas").value.trim(),
    hari: document.getElementById("jadwal-hari").value,
    jam_ke: document.getElementById("jadwal-jam-ke").value.trim(),
    jumlah_jam: Number(document.getElementById("jadwal-jumlah-jp").value) || 2,
  };
  const { error } = await supabaseClient.from("jadwal_guru").insert([payload]);
  if (error) return showToast(error.message, "error");
  document.getElementById("jadwal-form").reset();
  showToast("Jadwal mengajar ditambahkan!");
  fetchJadwal();
});

async function deleteJadwal(id) {
  await supabaseClient.from("jadwal_guru").delete().eq("id", id);
  fetchJadwal();
}

// =========================================================================
// SUBMENU 3: RINCIAN PEKAN EFEKTIF (RPE)
// =========================================================================
document.getElementById("rpe-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = document.getElementById("rpe-mapel-id").value;
  const mapelObj = mapelList.find((m) => m.id === mapelId);
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");

  const semester = document.getElementById("rpe-semester").value;
  const kaldikId = document.getElementById("rpe-kaldik-id").value;
  const kaldikObj = kaldikList.find((k) => k.id === kaldikId) || kaldikList[0];
  const jadwalMapel = jadwalList.filter((j) => j.mapel_id === mapelId).map((j) => `${j.hari} (${j.kelas}, ${j.jumlah_jam} JP)`).join("; ");

  const btn = document.getElementById("btn-generate-rpe");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menghitung RPE...</span>`;
  lucide.createIcons();

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "RPE",
        mapel: mapelObj.nama_mapel,
        kelas: mapelObj.kelas,
        fase: mapelObj.fase,
        jpPerMinggu: mapelObj.jp_per_minggu,
        semester,
        tahunAjaran: mapelObj.tahun_ajaran,
        jadwalTeks: jadwalMapel,
        kaldikTeks: kaldikObj?.catatan_minggu_efektif || "",
        referensiCP: mapelObj.isi_cp,
        detail: document.getElementById("rpe-catatan").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal membuat RPE.");

    document.getElementById("rpe-output").innerHTML = data.result;
    document.getElementById("btn-word-rpe").disabled = false;

    await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id,
      mapel_id: mapelId,
      jenis_dokumen: "RPE",
      judul_dokumen: `RPE ${mapelObj.nama_mapel} - Semester ${semester}`,
      konten_html: data.result,
    }]);
    await refreshPlanningProgress();
    showToast("Dokumen RPE berhasil dibuat!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Proses RPE Sekarang</span>`;
    lucide.createIcons();
  }
});

// =========================================================================
// SUBMENU 4: ALUR TUJUAN PEMBELAJARAN (ATP)
// =========================================================================
async function onSelectATPMapel() {
  const mapelId = document.getElementById("atp-mapel-id").value;
  if (!mapelId) {
    atpList = [];
    renderATPView();
    return;
  }
  const { data } = await supabaseClient
    .from("atp_tp")
    .select("*")
    .eq("mapel_id", mapelId)
    .order("urutan", { ascending: true });
  atpList = data || [];
  renderATPView();
}

document.getElementById("atp-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = document.getElementById("atp-mapel-id").value;
  const mapelObj = mapelList.find((m) => m.id === mapelId);
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");

  if (atpList.length && !confirm("Analisis ulang dari AI akan mengganti daftar ATP mapel ini. Lanjutkan?")) return;

  const btn = document.getElementById("btn-generate-atp");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menganalisis CP...</span>`;
  lucide.createIcons();

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
    if (!res.ok) throw new Error(data.error || "Gagal menyusun ATP.");

    const items = Array.isArray(data.items) ? data.items : [];
    if (!items.length) throw new Error("AI tidak mengembalikan daftar TP.");

    await supabaseClient.from("atp_tp").delete().eq("mapel_id", mapelId);

    const rowsToInsert = items.map((item, idx) => ({
      user_id: currentUser.id,
      mapel_id: mapelId,
      urutan: idx + 1,
      kode_tp: item.kode_tp || `TP-${String(idx + 1).padStart(2, "0")}`,
      semester: item.semester === "Genap" ? "Genap" : "Ganjil",
      elemen: item.elemen || "-",
      capaian_pembelajaran: item.capaian_pembelajaran || "-",
      level_solo: item.level_solo || "Relational",
      tujuan_pembelajaran: item.tujuan_pembelajaran || "-",
      topik_materi: item.topik_materi || "-",
      strategi_model: item.strategi_model || "Project Based Learning (PjBL)",
      metode_pembelajaran: item.metode_pembelajaran || "Diskusi, Observasi, Praktik",
      alokasi_jp: Number(item.alokasi_jp) || mapelObj.jp_per_minggu || 4,
    }));

    const { error } = await supabaseClient.from("atp_tp").insert(rowsToInsert);
    if (error) throw new Error(error.message);

    showToast(`Berhasil menyusun ${rowsToInsert.length} Tujuan Pembelajaran!`);
    await onSelectATPMapel();
    await refreshPlanningProgress();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Analisis CP → ATP</span>`;
    lucide.createIcons();
  }
});

function buildATPFlowTableHTML(items, isWord = false) {
  const ganjil = items.filter((x) => x.semester !== "Genap");
  const genap = items.filter((x) => x.semester === "Genap");

  const renderRowCells = (list, bgHex, borderHex, badgeBg) => {
    if (!list.length) return "";
    const chunks = [];
    for (let i = 0; i < list.length; i += 4) {
      chunks.push(list.slice(i, i + 4));
    }
    return chunks.map((chunk, cIdx) => {
      const isLastChunk = cIdx === chunks.length - 1;
      const cells = chunk.map((item, idx) => {
        const hasNextInRow = idx < chunk.length - 1;
        const boxStyle = isWord
          ? `border:1.5px solid ${borderHex};background:${bgHex};padding:6px 8px;width:22%;vertical-align:top;font-size:8.5pt;`
          : `border:1.5px solid ${borderHex};background:${bgHex};padding:8px 10px;border-radius:10px;min-width:190px;max-width:230px;vertical-align:top;`;
        const arrowStyle = isWord
          ? `border:none;text-align:center;vertical-align:middle;font-size:13pt;font-weight:bold;color:#475569;width:3%;`
          : `border:none;text-align:center;vertical-align:middle;font-size:16px;font-weight:bold;color:#64748b;padding:0 4px;`;

        const boxHtml = `<td style="${boxStyle}">
          <div style="font-weight:bold;font-size:10px;color:${badgeBg};margin-bottom:2px;">${escapeHTML(item.kode_tp)} &bull; ${item.alokasi_jp} JP (${escapeHTML(item.level_solo || "")})</div>
          <div style="font-weight:bold;font-size:11px;color:#0f172a;margin-bottom:2px;">${escapeHTML(item.topik_materi)}</div>
          <div style="font-size:10px;color:#475569;">Elemen: ${escapeHTML(item.elemen || "-")}</div>
        </td>`;

        const arrowHtml = hasNextInRow
          ? `<td style="${arrowStyle}">&rarr;</td>`
          : !isLastChunk
          ? `<td style="${arrowStyle}">&#8628;</td>`
          : "";
        return boxHtml + arrowHtml;
      }).join("");
      return `<tr>${cells}</tr>`;
    }).join("");
  };

  const tblStyle = isWord
    ? `width:100%;border-collapse:separate;border-spacing:4px;margin:6px 0;`
    : `border-collapse:separate;border-spacing:6px;`;

  let html = "";
  if (ganjil.length) {
    html += `<div style="margin-bottom:8px;">
      <p style="font-size:11px;font-weight:bold;color:#065f46;margin-bottom:4px;">ALUR SEMESTER GANJIL (FASE AWAL)</p>
      <table style="${tblStyle}"><tbody>${renderRowCells(ganjil, "#ecfdf5", "#10b981", "#047857")}</tbody></table>
    </div>`;
  }
  if (ganjil.length && genap.length) {
    html += `<div style="text-align:center;font-weight:bold;color:#0f766e;font-size:12px;margin:4px 0;">&darr; LANJUT KE SEMESTER GENAP &darr;</div>`;
  }
  if (genap.length) {
    html += `<div>
      <p style="font-size:11px;font-weight:bold;color:#115e59;margin-bottom:4px;">ALUR SEMESTER GENAP (PENUNTASAN FASE)</p>
      <table style="${tblStyle}"><tbody>${renderRowCells(genap, "#f0fdfa", "#14b8a6", "#0f766e")}</tbody></table>
    </div>`;
  }
  return html;
}

function renderATPView() {
  const flowEl = document.getElementById("atp-flow-container");
  const tbody = document.getElementById("atp-tbody");
  const btnWord = document.getElementById("btn-word-atp");

  const totalJP = atpList.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const ganjilJP = atpList.filter((x) => x.semester === "Ganjil").reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const genapJP = atpList.filter((x) => x.semester === "Genap").reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);

  document.getElementById("atp-stat-total").textContent = `Total: ${atpList.length} TP (${totalJP} JP)`;
  document.getElementById("atp-stat-ganjil").textContent = `Ganjil: ${ganjilJP} JP`;
  document.getElementById("atp-stat-genap").textContent = `Genap: ${genapJP} JP`;
  btnWord.disabled = atpList.length === 0;

  if (!atpList.length) {
    flowEl.innerHTML = `<p class="text-xs text-slate-400 p-4 bg-slate-50 rounded-xl border border-slate-200">Belum ada alur TP untuk mata pelajaran ini.</p>`;
    tbody.innerHTML = `<tr><td colspan="9" class="p-8 text-center text-slate-400">Belum ada data ATP. Pilih mata pelajaran lalu klik <strong>Analisis CP → ATP</strong> atau klik <strong>+ Tambah Baris TP Manual</strong>.</td></tr>`;
    return;
  }

  flowEl.innerHTML = `<div class="p-3 rounded-xl bg-slate-50 border border-slate-200">${buildATPFlowTableHTML(atpList, false)}</div>`;

  tbody.innerHTML = atpList.map((item, idx) => `
    <tr class="hover:bg-slate-50/80 align-top">
      <td class="p-2.5">
        <div class="flex items-center gap-1">
          <span class="font-bold text-slate-800">#${idx + 1}</span>
          <button onclick="moveATPItem(${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="Geser Naik" class="p-0.5 rounded hover:bg-slate-200 disabled:opacity-30"><i data-lucide="arrow-up" class="w-3.5 h-3.5"></i></button>
          <button onclick="moveATPItem(${idx}, 1)" ${idx === atpList.length - 1 ? "disabled" : ""} title="Geser Turun" class="p-0.5 rounded hover:bg-slate-200 disabled:opacity-30"><i data-lucide="arrow-down" class="w-3.5 h-3.5"></i></button>
        </div>
        <span class="inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold ${item.semester === "Ganjil" ? "bg-emerald-100 text-emerald-800" : "bg-teal-100 text-teal-800"}">${escapeHTML(item.semester)}</span>
      </td>
      <td class="p-2.5 font-semibold text-slate-800">${escapeHTML(item.elemen || "-")}</td>
      <td class="p-2.5 text-[11px] text-slate-600">${escapeHTML(item.capaian_pembelajaran || "-")}</td>
      <td class="p-2.5 space-y-1">
        <div class="flex items-center gap-1.5">
          <span class="px-2 py-0.5 rounded bg-slate-800 text-white text-[10px] font-bold">${escapeHTML(item.kode_tp || `TP-${idx + 1}`)}</span>
          <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">${escapeHTML(item.level_solo || "Relational")}</span>
        </div>
        <p class="text-slate-800 leading-relaxed">${escapeHTML(item.tujuan_pembelajaran)}</p>
      </td>
      <td class="p-2.5 text-slate-700">${escapeHTML(item.topik_materi)}</td>
      <td class="p-2.5 text-slate-700">${escapeHTML(item.strategi_model || "-")}</td>
      <td class="p-2.5 text-slate-700">${escapeHTML(item.metode_pembelajaran || "-")}</td>
      <td class="p-2.5 text-center font-bold text-slate-900">${item.alokasi_jp} JP</td>
      <td class="p-2.5 text-center">
        <div class="flex items-center justify-center gap-1">
          <button onclick="openATPModal('${item.id}')" title="Edit TP" class="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
          <button onclick="deleteATPItem('${item.id}')" title="Hapus TP" class="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
        </div>
      </td>
    </tr>
  `).join("");

  lucide.createIcons();
}

function openATPModal(id = null) {
  const mapelId = document.getElementById("atp-mapel-id").value;
  if (!mapelId) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");
  const mapelObj = mapelList.find((m) => m.id === mapelId);

  document.getElementById("atp-item-form").reset();
  document.getElementById("atp-item-id").value = "";
  const nextNum = atpList.length + 1;
  document.getElementById("atp-item-kode").value = `TP-${String(nextNum).padStart(2, "0")}`;
  document.getElementById("atp-item-urutan").value = nextNum;
  document.getElementById("atp-item-jp").value = mapelObj?.jp_per_minggu || 4;
  document.getElementById("atp-item-cp").value = mapelObj?.isi_cp?.slice(0, 600) || "";
  document.getElementById("atp-modal-title").textContent = id ? "Edit Tujuan Pembelajaran (ATP)" : "Tambah Tujuan Pembelajaran Manual";

  if (id) {
    const item = atpList.find((x) => x.id === id);
    if (item) {
      document.getElementById("atp-item-id").value = item.id;
      document.getElementById("atp-item-kode").value = item.kode_tp || "";
      document.getElementById("atp-item-urutan").value = item.urutan || 1;
      document.getElementById("atp-item-semester").value = item.semester || "Ganjil";
      document.getElementById("atp-item-jp").value = item.alokasi_jp || 4;
      document.getElementById("atp-item-elemen").value = item.elemen || "";
      document.getElementById("atp-item-solo").value = item.level_solo || "Relational";
      document.getElementById("atp-item-cp").value = item.capaian_pembelajaran || "";
      document.getElementById("atp-item-tp").value = item.tujuan_pembelajaran || "";
      document.getElementById("atp-item-materi").value = item.topik_materi || "";
      document.getElementById("atp-item-strategi").value = item.strategi_model || "";
      document.getElementById("atp-item-metode").value = item.metode_pembelajaran || "";
    }
  }
  document.getElementById("atp-modal").classList.remove("hidden");
  lucide.createIcons();
}

function closeATPModal() {
  document.getElementById("atp-modal").classList.add("hidden");
}

document.getElementById("atp-item-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = document.getElementById("atp-mapel-id").value;
  const id = document.getElementById("atp-item-id").value;
  const payload = {
    user_id: currentUser.id,
    mapel_id: mapelId,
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
  closeATPModal();
  showToast("Baris Tujuan Pembelajaran disimpan!");
  await onSelectATPMapel();
  await refreshPlanningProgress();
});

async function moveATPItem(index, direction) {
  const targetIdx = index + direction;
  if (targetIdx < 0 || targetIdx >= atpList.length) return;
  const curr = atpList[index];
  const swap = atpList[targetIdx];
  await Promise.all([
    supabaseClient.from("atp_tp").update({ urutan: targetIdx + 1 }).eq("id", curr.id),
    supabaseClient.from("atp_tp").update({ urutan: index + 1 }).eq("id", swap.id),
  ]);
  await onSelectATPMapel();
}

async function deleteATPItem(id) {
  if (!confirm("Hapus Tujuan Pembelajaran ini dari ATP?")) return;
  const { error } = await supabaseClient.from("atp_tp").delete().eq("id", id);
  if (error) return showToast(error.message, "error");
  showToast("TP dihapus.");
  await onSelectATPMapel();
  await refreshPlanningProgress();
}

// =========================================================================
// SUBMENU 5: PROGRAM TAHUNAN (PROTA) & PROGRAM SEMESTER (PROMES)
// =========================================================================
async function onSelectProtaMapel() {
  const mapelId = document.getElementById("prota-mapel-id").value;
  const statusEl = document.getElementById("prota-atp-status");
  if (!mapelId) {
    protaAtpList = [];
    statusEl.textContent = "Pilih mapel untuk mengecek data ATP & RPE.";
    return;
  }

  const { data } = await supabaseClient
    .from("atp_tp")
    .select("*")
    .eq("mapel_id", mapelId)
    .order("urutan", { ascending: true });
  protaAtpList = data || [];

  const totalJP = protaAtpList.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const hasRPE = dokumenList.some((d) => d.mapel_id === mapelId && d.jenis_dokumen === "RPE");

  if (protaAtpList.length) {
    statusEl.innerHTML = `<span class="text-emerald-700 font-semibold">✓ Siap: ${protaAtpList.length} TP dari ATP (${totalJP} JP)</span> ${hasRPE ? "• RPE tersedia" : ""}`;
  } else {
    statusEl.innerHTML = `<span class="text-amber-700 font-semibold">⚠ Belum ada ATP untuk mapel ini (akan diturunkan langsung dari CP).</span>`;
  }

  const savedDoc = dokumenList.find((d) => d.mapel_id === mapelId && d.jenis_dokumen === "PROTA_PROMES");
  if (savedDoc) {
    document.getElementById("prota-output").innerHTML = savedDoc.konten_html;
    document.getElementById("btn-word-prota").disabled = false;
  } else {
    document.getElementById("prota-output").innerHTML = `<p class="text-slate-400 text-center py-12">Klik <strong>Proses Prota & Promes</strong> untuk menyusun dokumen.</p>`;
    document.getElementById("btn-word-prota").disabled = true;
  }
}

document.getElementById("protapromes-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = document.getElementById("prota-mapel-id").value;
  const mapelObj = mapelList.find((m) => m.id === mapelId);
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");

  const cakupanProta = document.getElementById("prota-cakupan").value;
  const kaldikId = document.getElementById("prota-kaldik-id").value;
  const kaldikObj = kaldikList.find((k) => k.id === kaldikId) || kaldikList[0];

  const daftarATP = protaAtpList.length
    ? protaAtpList.map((t, i) => `${i + 1}. [${t.kode_tp}] Semester ${t.semester} | Elemen: ${t.elemen} | TP: ${t.tujuan_pembelajaran} | Materi: ${t.topik_materi} | Alokasi: ${t.alokasi_jp} JP`).join("\n")
    : "";

  const btn = document.getElementById("btn-generate-prota");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun Prota & Promes...</span>`;
  lucide.createIcons();

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "PROTA_PROMES",
        mapel: mapelObj.nama_mapel,
        kelas: mapelObj.kelas,
        fase: mapelObj.fase,
        jpPerMinggu: mapelObj.jp_per_minggu,
        tahunAjaran: mapelObj.tahun_ajaran,
        cakupanProta,
        kaldikTeks: kaldikObj?.catatan_minggu_efektif || "",
        referensiCP: mapelObj.isi_cp,
        daftarATP,
        detail: document.getElementById("prota-catatan").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal menyusun Prota & Promes.");

    document.getElementById("prota-output").innerHTML = data.result;
    document.getElementById("btn-word-prota").disabled = false;

    await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id,
      mapel_id: mapelId,
      jenis_dokumen: "PROTA_PROMES",
      judul_dokumen: `Prota & Promes ${mapelObj.nama_mapel}`,
      konten_html: data.result,
    }]);
    await refreshPlanningProgress();
    showToast("Dokumen Prota & Promes berhasil dibuat!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Proses Prota & Promes</span>`;
    lucide.createIcons();
  }
});

// =========================================================================
// EXPORT WORD (PORTRAIT & LANSKAP BER-KOP GAMBAR)
// =========================================================================
function buildKopHTML() {
  if (profilData?.kop_gambar) {
    return `<div style="text-align:center;margin-bottom:12px;"><img src="${profilData.kop_gambar}" style="max-width:100%;height:auto;" /></div>`;
  }
  if (profilData?.nama_sekolah) {
    return `<div style="text-align:center;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:14px;">
      <h2 style="margin:0;font-size:15pt;">${escapeHTML(profilData.nama_sekolah)}</h2>
      <p style="margin:2px 0 0;font-size:10pt;">${escapeHTML(profilData.alamat_sekolah || "")}</p>
    </div>`;
  }
  return "";
}

function buildSignatureHTML() {
  const namaGuru = currentUser?.user_metadata?.full_name || "Guru Mata Pelajaran";
  const nipGuru = profilData?.nip_guru || "-";
  const namaKepsek = profilData?.nama_kepsek || "Kepala Sekolah";
  const nipKepsek = profilData?.nip_kepsek || "-";
  return `<table style="width:100%;border:none;margin-top:28px;">
    <tr>
      <td style="border:none;width:50%;text-align:center;">
        Mengetahui,<br>Kepala Sekolah<br><br><br><br>
        <strong><u>${escapeHTML(namaKepsek)}</u></strong><br>NIP. ${escapeHTML(nipKepsek)}
      </td>
      <td style="border:none;width:50%;text-align:center;">
        Guru Mata Pelajaran,<br>&nbsp;<br><br><br><br>
        <strong><u>${escapeHTML(namaGuru)}</u></strong><br>NIP. ${escapeHTML(nipGuru)}
      </td>
    </tr>
  </table>`;
}

function downloadWordFromElement(elementId, prefix) {
  const content = document.getElementById(elementId).innerHTML;
  const fullHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><style>
      body{font-family:'Times New Roman',serif;font-size:11pt;line-height:1.4}
      table{width:100%;border-collapse:collapse;margin:10px 0}
      th,td{border:1px solid #000;padding:5px;vertical-align:top;font-size:10pt}
      th{background:#f1f5f9;font-weight:bold}
    </style></head>
    <body>${buildKopHTML()}${content}${buildSignatureHTML()}</body></html>`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", fullHtml], { type: "application/msword" }));
  link.download = `${prefix}_Dokumen.doc`;
  link.click();
}

function downloadWordLandscape(elementId, prefix) {
  const content = document.getElementById(elementId).innerHTML;
  const fullHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><style>
      @page { size: landscape; margin: 1.2cm; }
      body{font-family:'Times New Roman',serif;font-size:10pt;line-height:1.35}
      table{width:100%;border-collapse:collapse;margin:8px 0}
      th,td{border:1px solid #000;padding:4px;vertical-align:top;font-size:8.5pt}
      th{background:#f1f5f9;font-weight:bold;text-align:center}
    </style></head>
    <body>${buildKopHTML()}${content}${buildSignatureHTML()}</body></html>`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", fullHtml], { type: "application/msword" }));
  link.download = `${prefix}_Dokumen.doc`;
  link.click();
}

function downloadATPWord() {
  const mapelId = document.getElementById("atp-mapel-id").value;
  const mapelObj = mapelList.find((m) => m.id === mapelId);
  if (!mapelObj || !atpList.length) return;

  const flowDiagramWord = buildATPFlowTableHTML(atpList, true);

  const rowsHtml = atpList.map((item) => `
    <tr>
      <td>${escapeHTML(item.elemen || "-")}</td>
      <td>${escapeHTML(item.capaian_pembelajaran || "-")}</td>
      <td><strong>${escapeHTML(item.kode_tp)}</strong> (${escapeHTML(item.level_solo || "-")})<br>${escapeHTML(item.tujuan_pembelajaran)}</td>
      <td>${escapeHTML(item.topik_materi)}</td>
      <td>${escapeHTML(item.strategi_model || "-")}</td>
      <td>${escapeHTML(item.metode_pembelajaran || "-")}</td>
      <td style="text-align:center;">${item.alokasi_jp} JP<br><em>(${escapeHTML(item.semester)})</em></td>
    </tr>
  `).join("");

  const totalJP = atpList.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);

  const docBody = `
    <h3 style="text-align:center;margin-bottom:4px;">ALUR TUJUAN PEMBELAJARAN (ATP)</h3>
    <table style="width:100%;border:none;margin-bottom:10px;">
      <tr><td style="border:none;width:22%;"><strong>Mata Pelajaran</strong></td><td style="border:none;">: ${escapeHTML(mapelObj.nama_mapel)}</td></tr>
      <tr><td style="border:none;"><strong>Fase / Kelas</strong></td><td style="border:none;">: ${escapeHTML(mapelObj.fase)} / ${escapeHTML(mapelObj.kelas)}</td></tr>
      <tr><td style="border:none;"><strong>Tahun Ajaran</strong></td><td style="border:none;">: ${escapeHTML(mapelObj.tahun_ajaran || "2026/2027")} (Total: ${totalJP} JP)</td></tr>
    </table>
    <h4>I. DIAGRAM ALUR TUJUAN PEMBELAJARAN (LINIER 1 FASE)</h4>
    ${flowDiagramWord}
    <h4>II. LAMPIRAN MATRIKS RINCIAN ALUR TUJUAN PEMBELAJARAN</h4>
    <table style="width:100%;border-collapse:collapse;">
      <thead>
        <tr>
          <th style="border:1px solid #000;background:#f1f5f9;">Elemen</th>
          <th style="border:1px solid #000;background:#f1f5f9;">Capaian Pembelajaran (CP)</th>
          <th style="border:1px solid #000;background:#f1f5f9;">Kode & Tujuan Pembelajaran (TP)</th>
          <th style="border:1px solid #000;background:#f1f5f9;">Materi</th>
          <th style="border:1px solid #000;background:#f1f5f9;">Strategi / Model Pembelajaran</th>
          <th style="border:1px solid #000;background:#f1f5f9;">Metode Pembelajaran</th>
          <th style="border:1px solid #000;background:#f1f5f9;">Alokasi Waktu</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  `;

  const fullHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><style>
      @page { size: landscape; margin: 1.5cm; }
      body{font-family:'Times New Roman',serif;font-size:10.5pt;line-height:1.35}
      table{width:100%;border-collapse:collapse;margin:8px 0}
      th,td{border:1px solid #000;padding:5px;vertical-align:top;font-size:9.5pt}
      th{background:#f1f5f9;font-weight:bold;text-align:center}
    </style></head>
    <body>${buildKopHTML()}${docBody}${buildSignatureHTML()}</body></html>`;

  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", fullHtml], { type: "application/msword" }));
  link.download = `ATP_${mapelObj.nama_mapel.replace(/\s+/g, "_")}.doc`;
  link.click();
}

// =========================================================================
// JURNAL, ABSENSI & NILAI
// =========================================================================
async function fetchJurnal() {
  const { data } = await supabaseClient.from("jurnal_mengajar").select("*").order("tanggal", { ascending: false });
  jurnalData = data || [];
  renderJurnalTable();
}

function getFilteredJurnal() {
  const bulan = document.getElementById("filter-bulan").value;
  return bulan ? jurnalData.filter((j) => j.tanggal?.startsWith(bulan)) : jurnalData;
}

function renderJurnalTable() {
  const list = getFilteredJurnal();
  const tbody = document.getElementById("jurnal-tbody");
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-6 text-center text-slate-400">Belum ada data jurnal.</td></tr>`;
    return;
  }
  tbody.innerHTML = list.map((j) => `
    <tr>
      <td class="p-2.5">${escapeHTML(j.tanggal)}</td>
      <td class="p-2.5">${escapeHTML(j.jam_ke)}</td>
      <td class="p-2.5 font-semibold">${escapeHTML(j.kelas)}</td>
      <td class="p-2.5">${escapeHTML(j.mata_pelajaran)}</td>
      <td class="p-2.5">${escapeHTML(j.materi)} ${j.foto_url ? `<a href="${escapeHTML(j.foto_url)}" target="_blank" class="text-blue-600 underline ml-1">[Foto]</a>` : ""}</td>
      <td class="p-2.5">${escapeHTML(j.kehadiran)}</td>
      <td class="p-2.5">${escapeHTML(j.refleksi || "-")}</td>
      <td class="p-2.5 no-print">
        <button onclick="editJurnal('${j.id}')" class="text-amber-600 hover:underline mr-2">Edit</button>
        <button onclick="deleteJurnal('${j.id}')" class="text-red-600 hover:underline">Hapus</button>
      </td>
    </tr>
  `).join("");
}

document.getElementById("jurnal-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("jurnal-id").value;
  const payload = {
    user_id: currentUser.id,
    tanggal: document.getElementById("jurnal-tanggal").value,
    jam_ke: document.getElementById("jurnal-jam").value.trim(),
    kelas: document.getElementById("jurnal-kelas").value.trim(),
    mata_pelajaran: document.getElementById("jurnal-mapel").value.trim(),
    materi: document.getElementById("jurnal-materi").value.trim(),
    kehadiran: document.getElementById("jurnal-kehadiran").value.trim(),
    foto_url: document.getElementById("jurnal-foto").value.trim(),
    refleksi: document.getElementById("jurnal-refleksi").value.trim(),
  };
  const { error } = id
    ? await supabaseClient.from("jurnal_mengajar").update(payload).eq("id", id)
    : await supabaseClient.from("jurnal_mengajar").insert([payload]);
  if (error) return showToast(error.message, "error");
  resetJurnalForm();
  showToast("Jurnal berhasil disimpan!");
  fetchJurnal();
});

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

async function deleteJurnal(id) {
  if (!confirm("Hapus catatan jurnal ini?")) return;
  await supabaseClient.from("jurnal_mengajar").delete().eq("id", id);
  fetchJurnal();
}

function exportJurnalCSV() {
  const list = getFilteredJurnal();
  if (!list.length) return showToast("Tidak ada data jurnal.", "error");
  const rows = [["Tanggal", "Jam", "Kelas", "Mapel", "Materi", "Kehadiran", "Refleksi"], ...list.map((j) => [j.tanggal, j.jam_ke, j.kelas, j.mata_pelajaran, j.materi, j.kehadiran, j.refleksi || ""])];
  const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = "Jurnal_Mengajar.csv";
  a.click();
}

function printLaporanPDF() {
  document.getElementById("print-kop-area").innerHTML = buildKopHTML() + `<h3 style="margin:6px 0 0;font-weight:bold;">LAPORAN JURNAL MENGAJAR GURU</h3>`;
  window.print();
}

async function fetchSiswa() {
  const { data } = await supabaseClient.from("data_siswa").select("*").order("kelas").order("nama_siswa");
  siswaData = data || [];
  const kelasList = [...new Set(siswaData.map((s) => s.kelas))];
  const opts = `<option value="">Semua Kelas</option>` + kelasList.map((k) => `<option value="${escapeHTML(k)}">${escapeHTML(k)}</option>`).join("");
  document.getElementById("absensi-filter-kelas").innerHTML = opts;
  document.getElementById("nilai-filter-kelas").innerHTML = opts;
  renderAbsensiTable();
  renderNilaiTable();
}

document.getElementById("siswa-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id,
    kelas: document.getElementById("siswa-kelas").value.trim().toUpperCase(),
    nis: document.getElementById("siswa-nis").value.trim(),
    nama_siswa: document.getElementById("siswa-nama").value.trim(),
  };
  const { error } = await supabaseClient.from("data_siswa").insert([payload]);
  if (error) return showToast(error.message, "error");
  document.getElementById("siswa-nama").value = "";
  document.getElementById("siswa-nis").value = "";
  showToast("Siswa ditambahkan!");
  fetchSiswa();
});

async function fetchAbsensi() {
  const tgl = document.getElementById("absensi-tanggal").value;
  const { data } = await supabaseClient.from("absensi_siswa").select("*").eq("tanggal", tgl);
  absensiMap = {};
  (data || []).forEach((a) => { absensiMap[a.siswa_id] = a.status; });
  renderAbsensiTable();
}

function renderAbsensiTable() {
  const fk = document.getElementById("absensi-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  document.getElementById("absensi-tbody").innerHTML = list.map((s, idx) => {
    const st = absensiMap[s.id] || "Hadir";
    return `<tr>
      <td class="p-2.5">${idx + 1}</td>
      <td class="p-2.5 font-semibold">${escapeHTML(s.kelas)}</td>
      <td class="p-2.5">${escapeHTML(s.nama_siswa)}</td>
      <td class="p-2.5 space-x-1">
        ${["Hadir", "Sakit", "Izin", "Alpa"].map((opt) => `<button onclick="setAbsensi('${s.id}','${opt}')" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold ${st === opt ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"}">${opt}</button>`).join("")}
      </td>
    </tr>`;
  }).join("");
}

async function setAbsensi(siswaId, status) {
  const tanggal = document.getElementById("absensi-tanggal").value;
  await supabaseClient.from("absensi_siswa").upsert({ user_id: currentUser.id, siswa_id: siswaId, tanggal, status }, { onConflict: "siswa_id,tanggal" });
  absensiMap[siswaId] = status;
  renderAbsensiTable();
}

async function fetchNilai() {
  const mapel = document.getElementById("nilai-mapel").value.trim() || "Projek IPAS";
  const { data } = await supabaseClient.from("nilai_siswa").select("*").eq("mata_pelajaran", mapel);
  nilaiMap = {};
  (data || []).forEach((n) => { nilaiMap[n.siswa_id] = n; });
  renderNilaiTable();
}

function renderNilaiTable() {
  const fk = document.getElementById("nilai-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  document.getElementById("nilai-tbody").innerHTML = list.map((s, idx) => {
    const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
    const avg = ((Number(n.nilai_tugas) + Number(n.nilai_uh) + Number(n.nilai_sts) + Number(n.nilai_sas)) / 4).toFixed(1);
    return `<tr>
      <td class="p-2.5">${idx + 1}</td>
      <td class="p-2.5 font-semibold">${escapeHTML(s.kelas)}</td>
      <td class="p-2.5">${escapeHTML(s.nama_siswa)}</td>
      <td class="p-2 text-center"><input type="number" id="tgs-${s.id}" value="${n.nilai_tugas}" class="w-14 px-1.5 py-1 border rounded text-center" /></td>
      <td class="p-2 text-center"><input type="number" id="uh-${s.id}" value="${n.nilai_uh}" class="w-14 px-1.5 py-1 border rounded text-center" /></td>
      <td class="p-2 text-center"><input type="number" id="sts-${s.id}" value="${n.nilai_sts}" class="w-14 px-1.5 py-1 border rounded text-center" /></td>
      <td class="p-2 text-center"><input type="number" id="sas-${s.id}" value="${n.nilai_sas}" class="w-14 px-1.5 py-1 border rounded text-center" /></td>
      <td class="p-2.5 text-center font-bold">${avg}</td>
      <td class="p-2.5 text-center"><button onclick="saveNilai('${s.id}')" class="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold">Simpan</button></td>
    </tr>`;
  }).join("");
}

async function saveNilai(siswaId) {
  const mapel = document.getElementById("nilai-mapel").value.trim() || "Projek IPAS";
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
  showToast("Nilai disimpan!");
  fetchNilai();
}

function exportNilaiCSV() {
  const fk = document.getElementById("nilai-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  const rows = [["No", "Kelas", "Nama", "Tugas", "UH", "STS", "SAS", "Rata-rata"], ...list.map((s, i) => {
    const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
    const avg = ((Number(n.nilai_tugas) + Number(n.nilai_uh) + Number(n.nilai_sts) + Number(n.nilai_sas)) / 4).toFixed(1);
    return [i + 1, s.kelas, s.nama_siswa, n.nilai_tugas, n.nilai_uh, n.nilai_sts, n.nilai_sas, avg];
  })];
  const csv = "\uFEFF" + rows.map((r) => r.join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = "Leger_Nilai.csv";
  a.click();
}
