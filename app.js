// =============================================================================
// FILE: app.js
// Kotak Digital Pak El — Portal Kang-Guru
// PENTING: Ganti baris ke-7 dengan Publishable / Anon Key Supabase Anda!
// =============================================================================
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
let protaATPList = [];
let jurnalData = [];
let siswaData = [];
let absensiMap = {};
let nilaiMap = {};
let arsipList = [];
let cacheArsipAktif = null;
let cacheHasilModulHTML = "";
let cacheModulJudul = "Modul_Ajar";
let cacheProtaHTML = "";
let cacheFitGanjil = null;
let cacheFitGenap = null;

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

// Konfigurasi default kalender minggu per bulan (dapat diubah klik di tabel Promes)
const BULAN_GANJIL = [
  { key: "Jul", nama: "Juli", minggu: 4 },
  { key: "Agu", nama: "Agustus", minggu: 4 },
  { key: "Sep", nama: "September", minggu: 4 },
  { key: "Okt", nama: "Oktober", minggu: 5 },
  { key: "Nov", nama: "November", minggu: 4 },
  { key: "Des", nama: "Desember", minggu: 4 },
];
const BULAN_GENAP = [
  { key: "Jan", nama: "Januari", minggu: 4 },
  { key: "Feb", nama: "Februari", minggu: 4 },
  { key: "Mar", nama: "Maret", minggu: 4 },
  { key: "Apr", nama: "April", minggu: 5 },
  { key: "Mei", nama: "Mei", minggu: 4 },
  { key: "Jun", nama: "Juni", minggu: 4 },
];

const AGENDA_TIDAK_EFEKTIF = [
  { kode: "MPLS", label: "MPLS / Orientasi" },
  { kode: "LHB", label: "Libur Hari Besar / Raya" },
  { kode: "STS", label: "STS (Tengah Semester)" },
  { kode: "SAS", label: "SAS / SAT (Akhir Sem.)" },
  { kode: "RPR", label: "Ol. Nilai & Rapor" },
  { kode: "CAD", label: "Cadangan / Remidi" },
  { kode: "LIB", label: "Libur Semester" },
];

let agendaGanjil = {
  "Jul-1": "LIB",
  "Jul-2": "MPLS",
  "Okt-2": "STS",
  "Des-1": "SAS",
  "Des-2": "SAS",
  "Des-3": "RPR",
  "Des-4": "LIB",
};
let agendaGenap = {
  "Mar-1": "STS",
  "Mar-2": "LHB",
  "Mei-4": "CAD",
  "Jun-1": "SAS",
  "Jun-2": "SAS",
  "Jun-3": "RPR",
  "Jun-4": "LIB",
};

const INDIKATOR_VERIFIKASI_LK = [
  "Identitas satuan pendidikan (dari profil), guru, kelas, & alokasi JP sesuai input pengajar",
  "8 Dimensi Profil Lulusan relevan & tampak nyata dalam aktivitas belajar",
  "Keselarasan CP (Kepka 046/2025), TP, langkah pembelajaran, dan asesmen",
  "Kerangka PM lengkap: Praktik Pedagogis, Kemitraan, Lingkungan (fisik/virtual/budaya), Digital",
  "Pengalaman belajar eksplisit: Memahami – Mengaplikasi – Merefleksi",
  "Prinsip PM tampak jelas: Berkesadaran (Mindful), Bermakna (Meaningful), Menggembirakan (Joyful)",
  "Interaksi saling memuliakan (verbal & nonverbal) tergambar di langkah inti",
  "Asesmen lengkap: Diagnostik, Formatif (Deskripsi Kriteria), Sumatif (Interval Nilai 0–100)",
  "Lampiran LK 3 (Bukti, Catatan, & Refleksi Guru) siap dipakai observer tanpa skor/poin",
  "Total menit tiap pertemuan pas sesuai jumlah JP x menit/JP",
];

function showToast(msg, type = "success") {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.className = `fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-white text-xs font-semibold ${
    type === "error" ? "bg-red-600" : "bg-emerald-700"
  }`;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3500);
}

function escapeHTML(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// =========================================================================
// HELPER JP DINAMIS (MURNI DARI INPUT PENGAJAR, TANPA ANGKA PATEN)
// =========================================================================
function ambilJPPerMingguGuru(mapelId) {
  const jadwalMapel = jadwalList.filter((j) => String(j.mapel_id) === String(mapelId));
  const jpJadwal = jadwalMapel.reduce((sum, item) => sum + (Number(item.jumlah_jam) || 0), 0);
  if (jpJadwal > 0) return { jp: jpJadwal, sumber: "jadwal_guru" };

  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  const jpMapel = Number(mapelObj?.jp_per_minggu) || 0;
  return { jp: jpMapel, sumber: jpMapel > 0 ? "mata_pelajaran" : "kosong" };
}

// =========================================================================
// AUTH & NAVIGASI
// =========================================================================
function switchAuthMode(mode) {
  authMode = mode;
  document.getElementById("nama-field").classList.toggle("hidden", mode === "login");
  document.getElementById("auth-submit-btn").textContent = mode === "login" ? "Masuk ke Dasbor" : "Daftar Akun Baru";
  document.getElementById("tab-login").className =
    mode === "login"
      ? "py-2 text-xs font-semibold rounded-lg bg-white text-emerald-700 shadow-sm"
      : "py-2 text-xs font-semibold rounded-lg text-slate-600";
  document.getElementById("tab-register").className =
    mode === "register"
      ? "py-2 text-xs font-semibold rounded-lg bg-white text-emerald-700 shadow-sm"
      : "py-2 text-xs font-semibold rounded-lg text-slate-600";
}

document.getElementById("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  if (authMode === "register") {
    const fullName = document.getElementById("auth-nama").value.trim();
    const { error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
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
    await Promise.all([fetchProfil(), fetchMapel(), fetchKaldik(), fetchJadwal(), fetchJurnal(), fetchSiswa(), fetchArsip()]);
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
  document.querySelectorAll(".view-section").forEach((el) => el.classList.add("hidden"));
  document.getElementById(`view-${viewName}`)?.classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.className = "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50";
  });
  const active = document.getElementById(`nav-${viewName}`);
  if (active) {
    active.className = "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700";
  }
  if (viewName === "prota") {
    syncMapelDropdowns();
  } else if (viewName === "modul") {
    syncMapelDropdowns();
  } else if (viewName === "arsip") {
    fetchArsip();
  }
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
  const { data } = await supabaseClient.from("profil_sekolah").select("*").maybeSingle();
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
  const { data } = await supabaseClient.from("mata_pelajaran").select("*").order("created_at", { ascending: true });
  mapelList = data || [];
  renderMapelGrid();
  syncMapelDropdowns();
}

function syncMapelDropdowns() {
  const opts =
    `<option value="">-- Pilih Mata Pelajaran --</option>` +
    mapelList
      .map(
        (m) =>
          `<option value="${m.id}">${escapeHTML(m.nama_mapel)} (${escapeHTML(m.fase)} • ${escapeHTML(m.kelas)})</option>`
      )
      .join("");
  ["jadwal-mapel-id", "rpe-mapel-id", "atp-mapel-id", "prota-mapel-id", "modul-mapel"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      const prev = el.value;
      el.innerHTML = opts;
      if (prev && mapelList.some((m) => String(m.id) === String(prev))) el.value = prev;
    }
  });
}

function renderMapelGrid() {
  const grid = document.getElementById("mapel-grid");
  if (!mapelList.length) {
    grid.innerHTML = `<div class="col-span-full bg-white p-8 rounded-2xl border border-dashed border-slate-300 text-center text-sm text-slate-400">Belum ada mata pelajaran. Klik <strong>+ Tambah Mapel</strong> di kanan atas.</div>`;
    return;
  }
  grid.innerHTML = mapelList
    .map(
      (m) => `
    <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-3">
      <div class="space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">${escapeHTML(m.fase)} • ${escapeHTML(m.jp_per_minggu)} JP/Minggu</span>
            <h3 class="text-base font-bold text-slate-900 mt-1">${escapeHTML(m.nama_mapel)}</h3>
            <p class="text-xs text-slate-500">Kelas: ${escapeHTML(m.kelas)} &bull; TA ${escapeHTML(m.tahun_ajaran || "2026/2027")}</p>
          </div>
          <div class="flex items-center gap-1">
            <button type="button" onclick="openMapelModal('${m.id}')" title="Edit Mapel" class="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50"><i data-lucide="pencil" class="w-4 h-4"></i></button>
            <button type="button" onclick="deleteMapel('${m.id}')" title="Hapus Mapel" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>
        </div>
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-600 space-y-1">
          <p class="font-semibold text-slate-700 flex items-center gap-1"><i data-lucide="file-text" class="w-3.5 h-3.5 text-emerald-600"></i> ${escapeHTML(m.nama_file_cp || "Teks CP Tersimpan")}</p>
          <p class="line-clamp-3 text-[11px] text-slate-500">${escapeHTML(m.isi_cp)}</p>
        </div>
      </div>
    </div>`
    )
    .join("");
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
  if (name.endsWith(".txt")) return await file.text();
  if (name.endsWith(".docx") && window.mammoth) {
    const arrayBuffer = await file.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer });
    return res.value;
  }
  if (name.endsWith(".pdf") && window.pdfjsLib) {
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
  const selectRPE = document.getElementById("rpe-kaldik-id");
  selectRPE.innerHTML =
    `<option value="">-- Otomatis / Kaldik Standar --</option>` +
    kaldikList.map((k) => `<option value="${k.id}">${escapeHTML(k.nama_kaldik)} (${escapeHTML(k.semester || "")})</option>`).join("");
  if (!kaldikList.length) {
    listEl.innerHTML = `<p class="text-slate-400">Belum ada dokumen kaldik tersimpan.</p>`;
    return;
  }
  listEl.innerHTML = kaldikList
    .map(
      (k) => `
    <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 gap-2">
      <div class="truncate">${k.link_drive ? `<a href="${escapeHTML(k.link_drive)}" target="_blank" rel="noopener" class="font-semibold text-blue-700 hover:underline">${escapeHTML(k.nama_kaldik)}</a>` : `<span class="font-semibold text-slate-700">${escapeHTML(k.nama_kaldik)}</span>`} (${escapeHTML(k.tahun_ajaran || "")})</div>
      <button type="button" onclick="deleteKaldik('${k.id}')" class="text-slate-400 hover:text-red-600"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
    </div>`
    )
    .join("");
  lucide.createIcons();
}

async function handleKaldikFileRead(e) {
  const file = e.target.files[0];
  if (!file) return;
  const text = await extractTextFromFile(file);
  if (text.trim()) {
    document.getElementById("kaldik-catatan").value = text.trim().slice(0, 4000);
    showToast("Teks Kaldik berhasil dibaca!");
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
  if (!confirm("Hapus Kaldik ini?")) return;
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
    return;
  }
  listEl.innerHTML = jadwalList
    .map(
      (j) => `
    <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
      <div>
        <p class="font-bold text-slate-800">${escapeHTML(j.hari)} (Jam ${escapeHTML(j.jam_ke)}) • ${escapeHTML(j.jumlah_jam)} JP</p>
        <p class="text-[11px] text-slate-500">${escapeHTML(j.nama_mapel)} — Kelas ${escapeHTML(j.kelas)}</p>
      </div>
      <button type="button" onclick="deleteJadwal('${j.id}')" class="text-slate-400 hover:text-red-600"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
    </div>`
    )
    .join("");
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
  const jpInfo = ambilJPPerMingguGuru(mapelId);
  const jadwalMapel = jadwalList
    .filter((j) => j.mapel_id === mapelId)
    .map((j) => `${j.hari} (${j.kelas}, ${j.jumlah_jam} JP)`)
    .join("; ");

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
        namaSekolah: profilData?.nama_sekolah || "",
        mapel: mapelObj.nama_mapel,
        kelas: mapelObj.kelas,
        fase: mapelObj.fase,
        jpPerMinggu: jpInfo.jp || mapelObj.jp_per_minggu,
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

    await supabaseClient.from("dokumen_perangkat").insert([
      {
        user_id: currentUser.id,
        mapel_id: mapelId,
        jenis_dokumen: "RPE",
        judul_dokumen: `RPE ${mapelObj.nama_mapel} - Semester ${semester}`,
        konten_html: data.result,
      },
    ]);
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

  const jpInfo = ambilJPPerMingguGuru(mapelId);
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
        jpPerMinggu: jpInfo.jp || mapelObj.jp_per_minggu,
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
    const stepDefault = jpInfo.jp || mapelObj.jp_per_minggu || 2;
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
      alokasi_jp: Number(item.alokasi_jp) || stepDefault,
    }));

    const { error } = await supabaseClient.from("atp_tp").insert(rowsToInsert);
    if (error) throw new Error(error.message);
    showToast(`Berhasil menyusun ${rowsToInsert.length} Tujuan Pembelajaran!`);
    await onSelectATPMapel();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Analisis CP → ATP</span>`;
    lucide.createIcons();
  }
});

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
    flowEl.innerHTML = `<p class="text-xs text-slate-400">Belum ada alur TP untuk mata pelajaran ini.</p>`;
    tbody.innerHTML = `<tr><td colspan="9" class="p-8 text-center text-slate-400">Belum ada data ATP. Pilih mata pelajaran lalu klik <strong>Analisis CP &rarr; ATP</strong> atau <strong>+ Tambah Baris TP Manual</strong>.</td></tr>`;
    return;
  }

  flowEl.innerHTML = atpList
    .map(
      (item, idx) => `
    <div class="flex items-center gap-2">
      <div class="px-3 py-2 rounded-xl border ${item.semester === "Ganjil" ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-teal-50 border-teal-200 text-teal-900"} max-w-[230px]">
        <div class="flex items-center justify-between gap-2 text-[10px] font-bold">
          <span>${escapeHTML(item.kode_tp || `TP-${idx + 1}`)} • ${escapeHTML(item.semester)}</span>
          <span class="px-1.5 py-0.5 rounded bg-white/80">${item.alokasi_jp} JP</span>
        </div>
        <p class="text-[11px] font-semibold mt-0.5 line-clamp-2">${escapeHTML(item.topik_materi)}</p>
        <p class="text-[10px] opacity-75 mt-0.5">${escapeHTML(item.level_solo || "")}</p>
      </div>
      ${idx < atpList.length - 1 ? `<i data-lucide="arrow-right" class="w-4 h-4 text-slate-400 shrink-0"></i>` : ""}
    </div>`
    )
    .join("");

  tbody.innerHTML = atpList
    .map(
      (item, idx) => `
    <tr class="hover:bg-slate-50/80 align-top">
      <td class="p-2.5">
        <div class="flex items-center gap-1">
          <span class="font-bold text-slate-800">#${idx + 1}</span>
          <button type="button" onclick="moveATPItem(${idx}, -1)" ${idx === 0 ? "disabled" : ""} class="p-0.5 rounded hover:bg-slate-200 disabled:opacity-30"><i data-lucide="arrow-up" class="w-3.5 h-3.5"></i></button>
          <button type="button" onclick="moveATPItem(${idx}, 1)" ${idx === atpList.length - 1 ? "disabled" : ""} class="p-0.5 rounded hover:bg-slate-200 disabled:opacity-30"><i data-lucide="arrow-down" class="w-3.5 h-3.5"></i></button>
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
          <button type="button" onclick="openATPModal('${item.id}')" class="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
          <button type="button" onclick="deleteATPItem('${item.id}')" class="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
        </div>
      </td>
    </tr>`
    )
    .join("");
  lucide.createIcons();
}

function openATPModal(id = null) {
  const mapelId = document.getElementById("atp-mapel-id").value;
  if (!mapelId) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");
  const jpInfo = ambilJPPerMingguGuru(mapelId);
  const mapelObj = mapelList.find((m) => m.id === mapelId);

  document.getElementById("atp-item-form").reset();
  document.getElementById("atp-item-id").value = "";
  const nextNum = atpList.length + 1;
  document.getElementById("atp-item-kode").value = `TP-${String(nextNum).padStart(2, "0")}`;
  document.getElementById("atp-item-urutan").value = nextNum;
  document.getElementById("atp-item-jp").value = jpInfo.jp || mapelObj?.jp_per_minggu || 2;
  document.getElementById("atp-item-cp").value = mapelObj?.isi_cp?.slice(0, 600) || "";
  document.getElementById("atp-modal-title").textContent = id ? "Edit Tujuan Pembelajaran (ATP)" : "Tambah Tujuan Pembelajaran Manual";

  if (id) {
    const item = atpList.find((x) => x.id === id);
    if (item) {
      document.getElementById("atp-item-id").value = item.id;
      document.getElementById("atp-item-kode").value = item.kode_tp || "";
      document.getElementById("atp-item-urutan").value = item.urutan || 1;
      document.getElementById("atp-item-semester").value = item.semester || "Ganjil";
      document.getElementById("atp-item-jp").value = item.alokasi_jp || 2;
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
}

// =========================================================================
// SUBMENU 5: PROTA & PROMES (AUTO-FIT JP DINAMIS SESUAI INPUT PENGAJAR)
// =========================================================================
function daftarSlotMinggu(bulanArr, agendaMap) {
  const slots = [];
  bulanArr.forEach((b) => {
    for (let m = 1; m <= b.minggu; m++) {
      const id = `${b.key}-${m}`;
      slots.push({ id, bulan: b.key, m, kode: agendaMap[id] || null });
    }
  });
  return slots;
}

function paskanAlokasiTPKeKapasitas(daftarTP, kapasitasJP, jpInputGuru, autoFit = true) {
  const step = Number(jpInputGuru);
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

  if (!autoFit || !aktif.length || !Number.isFinite(step) || step <= 0 || target === 0) {
    const total = aktif.reduce((acc, tp) => acc + tp.alokasi_jp, 0);
    return {
      tpAktif: aktif,
      tpDikeluarkan: dikeluarkan,
      totalAwal,
      totalAkhir: total,
      selisihAwal: target - totalAwal,
      selisihAkhir: target - total,
    };
  }

  let total = aktif.reduce((acc, tp) => acc + tp.alokasi_jp, 0);

  // KASUS 1: KELEBIHAN JP -> Tambah JP tiap TP merata per kelipatan input guru
  if (total < target) {
    let sisa = target - total;
    while (sisa >= step) {
      let idxPilih = 0;
      for (let i = 1; i < aktif.length; i++) {
        // Prioritas TP ber-JP terkecil; bila seri, pilih TP lebih akhir (proyek/analisis)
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
        if (aktif[i].alokasi_jp <= aktif[idxSisa].alokasi_jp) idxSisa = i;
      }
      aktif[idxSisa].alokasi_jp += sisa;
      total += sisa;
    }
  }
  // KASUS 2: KEKURANGAN JP -> Pangkas JP dari TP terbesar, lalu keluarkan TP terakhir jika masih kurang
  else if (total > target) {
    let kurang = total - target;
    while (kurang > 0) {
      let idxMax = -1;
      for (let i = 0; i < aktif.length; i++) {
        if (aktif[i].alokasi_jp > step) {
          if (idxMax === -1 || aktif[i].alokasi_jp >= aktif[idxMax].alokasi_jp) idxMax = i;
        }
      }
      if (idxMax === -1) break;
      const potong = Math.min(step, aktif[idxMax].alokasi_jp - step, kurang);
      aktif[idxMax].alokasi_jp -= potong;
      total -= potong;
      kurang -= potong;
    }
    while (kurang > 0 && aktif.length > 0) {
      const lepas = aktif.pop();
      lepas.catatan_penyesuaian = `Dikeluarkan/digeser (${lepas.alokasi_jp_awal} JP awal) karena kapasitas KBM kurang.`;
      dikeluarkan.unshift(lepas);
      total -= lepas.alokasi_jp;
      kurang = total - target;
    }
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
    tpAktif: aktif,
    tpDikeluarkan: dikeluarkan,
    totalAwal,
    totalAkhir: total,
    selisihAwal: target - totalAwal,
    selisihAkhir: target - total,
  };
}

function distribusikanTPKeSlotEfektif(tpAktif, slots, jpInput) {
  const efektifIndices = [];
  slots.forEach((s, i) => {
    if (!s.kode) efektifIndices.push(i);
  });
  const totalJPPerSlot = Array(slots.length).fill(0);
  const matrix = tpAktif.map(() => Array(slots.length).fill(0));

  let ptr = 0;
  let sisaDiSlot = jpInput;

  tpAktif.forEach((tp, rowIdx) => {
    let butuh = Number(tp.alokasi_jp) || 0;
    while (butuh > 0 && ptr < efektifIndices.length) {
      const slotIdx = efektifIndices[ptr];
      const isi = Math.min(butuh, sisaDiSlot);
      matrix[rowIdx][slotIdx] += isi;
      totalJPPerSlot[slotIdx] += isi;
      butuh -= isi;
      sisaDiSlot -= isi;
      if (sisaDiSlot <= 0) {
        ptr++;
        sisaDiSlot = jpInput;
      }
    }
  });

  return { matrix, totalJPPerSlot };
}

function ubahAgendaMinggu(semesterKey, slotId) {
  const pilihan = document.getElementById("prota-kode-aktif").value;
  const targetMap = semesterKey === "ganjil" ? agendaGanjil : agendaGenap;
  if (pilihan === "TOGGLE") {
    delete targetMap[slotId];
  } else {
    if (targetMap[slotId] === pilihan) delete targetMap[slotId];
    else targetMap[slotId] = pilihan;
  }
  renderProtaPromesAll();
}

async function onSelectProtaMapel() {
  const mapelId = document.getElementById("prota-mapel-id").value;
  const infoEl = document.getElementById("prota-jp-source-info");
  if (!mapelId) {
    protaATPList = [];
    document.getElementById("prota-jp-minggu").value = "";
    infoEl.classList.add("hidden");
    document.getElementById("prota-warning-box").classList.add("hidden");
    document.getElementById("prota-promes-output").innerHTML = `<div class="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-400">Pilih mata pelajaran untuk memuat Prota &amp; Promes.</div>`;
    ["btn-simpan-autofit-atp", "btn-simpan-prota-arsip", "btn-word-prota"].forEach((id) => (document.getElementById(id).disabled = true));
    return;
  }

  const jpInfo = ambilJPPerMingguGuru(mapelId);
  document.getElementById("prota-jp-minggu").value = jpInfo.jp > 0 ? jpInfo.jp : "";
  if (jpInfo.jp > 0) {
    infoEl.textContent =
      jpInfo.sumber === "jadwal_guru"
        ? `JP per minggu otomatis ditarik dari Submenu 2b (Jadwal Guru): ${jpInfo.jp} JP/minggu. Anda tetap bisa menyesuaikannya di kotak JP / Minggu.`
        : `JP per minggu otomatis ditarik dari Submenu 1 (Mata Pelajaran): ${jpInfo.jp} JP/minggu. Anda tetap bisa menyesuaikannya di kotak JP / Minggu.`;
    infoEl.classList.remove("hidden");
  } else {
    infoEl.textContent = "JP per minggu belum diatur di Submenu 1/2b. Silakan ketik manual di kotak JP / Minggu.";
    infoEl.classList.remove("hidden");
  }

  const { data } = await supabaseClient
    .from("atp_tp")
    .select("*")
    .eq("mapel_id", mapelId)
    .order("urutan", { ascending: true });
  protaATPList = data || [];
  renderProtaPromesAll();
}

function renderTabelPromesHTML(judul, semesterKey, bulanArr, agendaMap, fitResult, jpInput, forWord = false) {
  const slots = daftarSlotMinggu(bulanArr, agendaMap);
  const totalPekan = slots.length;
  const pekanTidakEfektif = slots.filter((s) => !!s.kode).length;
  const pekanEfektif = totalPekan - pekanTidakEfektif;
  const kapasitasKBM = pekanEfektif * jpInput;
  const { matrix, totalJPPerSlot } = distribusikanTPKeSlotEfektif(fitResult.tpAktif, slots, jpInput);

  const headerBulan = bulanArr
    .map((b) => `<th colspan="${b.minggu}" style="text-align:center;border:1px solid #94a3b8;background:#f1f5f9;padding:4px;font-size:11px;">${b.nama}</th>`)
    .join("");
  const headerMinggu = slots
    .map((s) => `<th style="text-align:center;border:1px solid #94a3b8;background:#f8fafc;padding:2px;font-size:10px;">${s.m}</th>`)
    .join("");

  const rowsTP = fitResult.tpAktif.length
    ? fitResult.tpAktif
        .map((tp, rIdx) => {
          const badge = tp.catatan_penyesuaian
            ? `<div style="font-size:9px;color:#047857;font-weight:600;">${escapeHTML(tp.catatan_penyesuaian)}</div>`
            : "";
          const selMinggu = slots
            .map((s, cIdx) => {
              const val = matrix[rIdx][cIdx];
              if (val > 0) return `<td class="promes-cell promes-jp" style="border:1px solid #cbd5e1;text-align:center;background:#ecfdf5;color:#065f46;font-weight:700;font-size:10px;">${val}</td>`;
              return `<td class="promes-cell promes-zero" style="border:1px solid #cbd5e1;text-align:center;color:#94a3b8;font-size:10px;">-</td>`;
            })
            .join("");
          return `
        <tr>
          <td style="border:1px solid #cbd5e1;text-align:center;padding:4px;font-size:11px;">${rIdx + 1}</td>
          <td style="border:1px solid #cbd5e1;padding:4px 6px;font-size:11px;"><strong>[${escapeHTML(tp.kode_tp || "TP")}]</strong> ${escapeHTML(tp.elemen || "")} — ${escapeHTML(tp.topik_materi || tp.tujuan_pembelajaran)}</td>
          <td style="border:1px solid #cbd5e1;text-align:center;padding:4px;font-size:11px;"><strong>${tp.alokasi_jp} JP</strong>${badge}</td>
          ${selMinggu}
        </tr>`;
        })
        .join("")
    : `<tr><td colspan="${3 + totalPekan}" style="border:1px solid #cbd5e1;padding:10px;text-align:center;color:#94a3b8;font-size:11px;">Belum ada TP pada semester ini di Submenu 4 (ATP).</td></tr>`;

  const rowAgendaHeader = `<tr><td colspan="${3 + totalPekan}" style="border:1px solid #cbd5e1;background:#e2e8f0;font-weight:700;font-size:10px;padding:4px 6px;text-transform:uppercase;">Rincian Kegiatan Tidak Efektif / Agenda Sekolah / Asesmen ${forWord ? "" : "(Klik sel untuk mengubah)"}</td></tr>`;

  const rowsAgenda = AGENDA_TIDAK_EFEKTIF.map((ag) => {
    const jml = slots.filter((s) => s.kode === ag.kode).length;
    if (forWord && jml === 0) return "";
    const selAg = slots
      .map((s) => {
        const aktif = s.kode === ag.kode;
        const clickAttr = forWord ? "" : `onclick="ubahAgendaMinggu('${semesterKey}','${s.id}')" title="Klik untuk set/hapus ${ag.kode}"`;
        const cls = aktif ? `code-${ag.kode}` : "promes-zero";
        const bgWord = aktif
          ? ag.kode === "STS" || ag.kode === "SAS"
            ? "#fee2e2"
            : ag.kode === "LHB" || ag.kode === "RPR"
              ? "#fef3c7"
              : ag.kode === "CAD"
                ? "#e0e7ff"
                : ag.kode === "MPLS"
                  ? "#cffafe"
                  : "#e2e8f0"
          : "#ffffff";
        return `<td ${clickAttr} class="promes-cell ${cls}" style="border:1px solid #cbd5e1;text-align:center;font-size:9px;background:${bgWord};${forWord ? "" : "cursor:pointer;"}">${aktif ? ag.kode : "-"}</td>`;
      })
      .join("");
    return `
    <tr>
      <td style="border:1px solid #cbd5e1;text-align:center;padding:3px;font-size:9px;font-weight:700;" class="code-${ag.kode}">${ag.kode}</td>
      <td style="border:1px solid #cbd5e1;padding:3px 6px;font-size:10px;">${escapeHTML(ag.label)}</td>
      <td style="border:1px solid #cbd5e1;text-align:center;padding:3px;font-size:10px;">${jml} Mgg</td>
      ${selAg}
    </tr>`;
  }).join("");

  const rowFooter = `
    <tr style="background:#f1f5f9;font-weight:700;">
      <td colspan="2" style="border:1px solid #94a3b8;padding:4px 6px;text-align:right;font-size:10px;">Jumlah JP Efektif KBM Terjadwal</td>
      <td style="border:1px solid #94a3b8;padding:4px;text-align:center;font-size:10px;">${fitResult.totalAkhir} JP</td>
      ${slots
        .map((s, idx) => {
          if (s.kode) return `<td style="border:1px solid #94a3b8;text-align:center;font-size:10px;color:#991b1b;background:#fef2f2;">0</td>`;
          const val = totalJPPerSlot[idx];
          const bg = val === 0 ? "#fef3c7" : "#ecfdf5";
          const col = val === 0 ? "#92400e" : "#065f46";
          return `<td style="border:1px solid #94a3b8;text-align:center;font-size:10px;background:${bg};color:${col};">${val}</td>`;
        })
        .join("")}
    </tr>`;

  return `
  <div class="${forWord ? "" : "bg-white rounded-2xl border border-slate-200 p-5 shadow-sm overflow-x-auto"}">
    <h3 style="font-size:13px;font-weight:700;margin-bottom:4px;color:#0f172a;">${judul}</h3>
    <p style="font-size:11px;color:#475569;margin-bottom:8px;">
      Total Pekan: <strong>${totalPekan} mgg</strong> |
      Pekan Efektif: <strong>${pekanEfektif} mgg</strong> |
      Pekan Tidak Efektif: <strong>${pekanTidakEfektif} mgg</strong> |
      Kapasitas KBM: <strong>${kapasitasKBM} JP</strong> (${pekanEfektif} &times; ${jpInput} JP) |
      Kebutuhan TP Awal: <strong>${fitResult.totalAwal} JP</strong> |
      Terjadwal: <strong>${fitResult.totalAkhir} JP</strong>
    </p>
    <table style="width:100%;border-collapse:collapse;">
      <thead>
        <tr>
          <th rowspan="2" style="border:1px solid #94a3b8;background:#f1f5f9;padding:4px;font-size:11px;width:30px;">No</th>
          <th rowspan="2" style="border:1px solid #94a3b8;background:#f1f5f9;padding:4px 6px;font-size:11px;min-width:210px;">Tujuan Pembelajaran / Materi &amp; Kegiatan</th>
          <th rowspan="2" style="border:1px solid #94a3b8;background:#f1f5f9;padding:4px;font-size:11px;width:95px;">Alokasi</th>
          ${headerBulan}
        </tr>
        <tr>${headerMinggu}</tr>
      </thead>
      <tbody>
        ${rowsTP}
        ${rowAgendaHeader}
        ${rowsAgenda}
        ${rowFooter}
      </tbody>
    </table>
  </div>`;
}

function renderProtaPromesAll() {
  const mapelId = document.getElementById("prota-mapel-id").value;
  const jpInput = Number(document.getElementById("prota-jp-minggu").value) || 0;
  const autoFit = document.getElementById("prota-autofit-toggle").checked;
  const container = document.getElementById("prota-promes-output");
  const warnBox = document.getElementById("prota-warning-box");

  if (!mapelId) return;
  if (jpInput <= 0) {
    container.innerHTML = `<div class="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl p-6 text-sm">Masukkan <strong>JP / Minggu</strong> sesuai jadwal mengajar Anda di kotak input di atas.</div>`;
    ["btn-simpan-autofit-atp", "btn-simpan-prota-arsip", "btn-word-prota"].forEach((id) => (document.getElementById(id).disabled = true));
    return;
  }

  const tpGanjilRaw = protaATPList.filter((t) => t.semester !== "Genap");
  const tpGenapRaw = protaATPList.filter((t) => t.semester === "Genap");

  const slotsGanjil = daftarSlotMinggu(BULAN_GANJIL, agendaGanjil);
  const slotsGenap = daftarSlotMinggu(BULAN_GENAP, agendaGenap);
  const peGanjil = slotsGanjil.filter((s) => !s.kode).length;
  const peGenap = slotsGenap.filter((s) => !s.kode).length;
  const kapGanjil = peGanjil * jpInput;
  const kapGenap = peGenap * jpInput;

  cacheFitGanjil = paskanAlokasiTPKeKapasitas(tpGanjilRaw, kapGanjil, jpInput, autoFit);
  cacheFitGenap = paskanAlokasiTPKeKapasitas(tpGenapRaw, kapGenap, jpInput, autoFit);

  // Kotak peringatan jika ada TP yang dikeluarkan karena kapasitas kurang
  const semuaKeluar = [...cacheFitGanjil.tpDikeluarkan, ...cacheFitGenap.tpDikeluarkan];
  if (semuaKeluar.length > 0) {
    warnBox.innerHTML =
      `<p class="font-bold">Perhatian: Ada ${semuaKeluar.length} TP yang dikurangi/digeser karena kapasitas KBM tidak mencukupi:</p>` +
      `<ul class="list-disc ml-5">` +
      semuaKeluar
        .map((tp) => `<li><strong>[${escapeHTML(tp.kode_tp || "TP")}]</strong> (${escapeHTML(tp.semester)}) — ${escapeHTML(tp.topik_materi || tp.tujuan_pembelajaran)} (${escapeHTML(tp.catatan_penyesuaian)})</li>`)
        .join("") +
      `</ul>`;
    warnBox.classList.remove("hidden");
  } else {
    warnBox.classList.add("hidden");
  }

  // Tabel I: Prota
  const semuaAktif = [
    ...cacheFitGanjil.tpAktif.map((x) => ({ ...x, semester: "Ganjil" })),
    ...cacheFitGenap.tpAktif.map((x) => ({ ...x, semester: "Genap" })),
  ];
  const protaRows = semuaAktif.length
    ? semuaAktif
        .map((tp, idx) => {
          const pertemuan = (tp.alokasi_jp / jpInput).toFixed(tp.alokasi_jp % jpInput === 0 ? 0 : 1);
          return `<tr>
          <td style="border:1px solid #cbd5e1;text-align:center;padding:5px;font-size:11px;">${idx + 1}</td>
          <td style="border:1px solid #cbd5e1;text-align:center;padding:5px;font-size:11px;">${escapeHTML(tp.semester)}</td>
          <td style="border:1px solid #cbd5e1;padding:5px 7px;font-size:11px;"><strong>[${escapeHTML(tp.kode_tp || "TP")}]</strong> ${escapeHTML(tp.tujuan_pembelajaran)}</td>
          <td style="border:1px solid #cbd5e1;padding:5px 7px;font-size:11px;">${escapeHTML(tp.topik_materi || "-")}</td>
          <td style="border:1px solid #cbd5e1;text-align:center;padding:5px;font-size:11px;"><strong>${tp.alokasi_jp} JP</strong>${tp.catatan_penyesuaian ? `<div style="font-size:9px;color:#047857;">${escapeHTML(tp.catatan_penyesuaian)}</div>` : ""}</td>
          <td style="border:1px solid #cbd5e1;text-align:center;padding:5px;font-size:11px;">${pertemuan} mgg</td>
        </tr>`;
        })
        .join("")
    : `<tr><td colspan="6" style="border:1px solid #cbd5e1;padding:10px;text-align:center;color:#94a3b8;font-size:11px;">Belum ada data TP di Submenu 4 (ATP).</td></tr>`;

  const htmlProtaTable = `
  <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm overflow-x-auto">
    <h3 style="font-size:13px;font-weight:700;margin-bottom:8px;color:#0f172a;">I. PROGRAM TAHUNAN (PROTA)</h3>
    <table style="width:100%;border-collapse:collapse;">
      <thead>
        <tr style="background:#f1f5f9;">
          <th style="border:1px solid #94a3b8;padding:5px;font-size:11px;width:32px;">No</th>
          <th style="border:1px solid #94a3b8;padding:5px;font-size:11px;width:72px;">Semester</th>
          <th style="border:1px solid #94a3b8;padding:5px 7px;font-size:11px;">Kode &amp; Tujuan Pembelajaran (TP)</th>
          <th style="border:1px solid #94a3b8;padding:5px 7px;font-size:11px;">Materi Pokok</th>
          <th style="border:1px solid #94a3b8;padding:5px;font-size:11px;width:100px;">Alokasi (JP)</th>
          <th style="border:1px solid #94a3b8;padding:5px;font-size:11px;width:82px;">Pertemuan</th>
        </tr>
      </thead>
      <tbody>${protaRows}</tbody>
    </table>
  </div>`;

  const htmlPromesGanjilWeb = renderTabelPromesHTML("II. PROGRAM SEMESTER (PROMES) — SEMESTER GANJIL (JULI – DESEMBER)", "ganjil", BULAN_GANJIL, agendaGanjil, cacheFitGanjil, jpInput, false);
  const htmlPromesGenapWeb = renderTabelPromesHTML("III. PROGRAM SEMESTER (PROMES) — SEMESTER GENAP (JANUARI – JUNI)", "genap", BULAN_GENAP, agendaGenap, cacheFitGenap, jpInput, false);

  const selG = kapGanjil - cacheFitGanjil.totalAkhir;
  const selGn = kapGenap - cacheFitGenap.totalAkhir;
  const totalKap = kapGanjil + kapGenap;
  const totalAkhir = cacheFitGanjil.totalAkhir + cacheFitGenap.totalAkhir;
  const totalSel = totalKap - totalAkhir;

  const htmlRekap = `
  <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm overflow-x-auto">
    <h3 style="font-size:13px;font-weight:700;margin-bottom:8px;color:#0f172a;">IV. REKAPITULASI KESEIMBANGAN JP 1 TAHUN AJARAN</h3>
    <table style="width:100%;border-collapse:collapse;">
      <thead>
        <tr style="background:#f1f5f9;">
          <th style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:left;">Semester</th>
          <th style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:center;">Pekan Efektif</th>
          <th style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:center;">Kapasitas KBM (JP)</th>
          <th style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:center;">Kebutuhan TP Awal</th>
          <th style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:center;">Terjadwal (Hasil Fit)</th>
          <th style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:center;">Selisih</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;">Ganjil (Jul–Des)</td>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;text-align:center;">${peGanjil} mgg</td>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;text-align:center;">${kapGanjil} JP</td>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;text-align:center;">${cacheFitGanjil.totalAwal} JP</td>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;text-align:center;font-weight:700;">${cacheFitGanjil.totalAkhir} JP</td>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;text-align:center;font-weight:700;color:${selG === 0 ? "#047857" : "#b45309"};">${selG} JP ${selG === 0 ? "(PAS)" : ""}</td>
        </tr>
        <tr>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;">Genap (Jan–Jun)</td>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;text-align:center;">${peGenap} mgg</td>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;text-align:center;">${kapGenap} JP</td>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;text-align:center;">${cacheFitGenap.totalAwal} JP</td>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;text-align:center;font-weight:700;">${cacheFitGenap.totalAkhir} JP</td>
          <td style="border:1px solid #cbd5e1;padding:6px;font-size:11px;text-align:center;font-weight:700;color:${selGn === 0 ? "#047857" : "#b45309"};">${selGn} JP ${selGn === 0 ? "(PAS)" : ""}</td>
        </tr>
        <tr style="background:#ecfdf5;font-weight:700;">
          <td style="border:1px solid #94a3b8;padding:6px;font-size:11px;">TOTAL 1 TAHUN</td>
          <td style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:center;">${peGanjil + peGenap} mgg</td>
          <td style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:center;">${totalKap} JP</td>
          <td style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:center;">${cacheFitGanjil.totalAwal + cacheFitGenap.totalAwal} JP</td>
          <td style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:center;">${totalAkhir} JP</td>
          <td style="border:1px solid #94a3b8;padding:6px;font-size:11px;text-align:center;color:${totalSel === 0 ? "#047857" : "#b45309"};">${totalSel} JP ${totalSel === 0 ? "(PAS)" : ""}</td>
        </tr>
      </tbody>
    </table>
  </div>`;

  container.innerHTML = htmlProtaTable + htmlPromesGanjilWeb + htmlPromesGenapWeb + htmlRekap;

  // Simpan versi HTML bersih untuk Word & Arsip
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  cacheProtaHTML =
    `<h3 style="text-align:center;">PROGRAM TAHUNAN &amp; PROGRAM SEMESTER</h3>
     <p style="text-align:center;font-size:11px;">Mata Pelajaran: <strong>${escapeHTML(mapelObj?.nama_mapel || "")}</strong> | Fase/Kelas: <strong>${escapeHTML(mapelObj?.fase || "-")} / ${escapeHTML(mapelObj?.kelas || "-")}</strong> | Alokasi Input Pengajar: <strong>${jpInput} JP/minggu</strong> | TA ${escapeHTML(mapelObj?.tahun_ajaran || "2026/2027")}</p>` +
    htmlProtaTable.replace(/class="[^"]*"/g, "") +
    "<br/>" +
    renderTabelPromesHTML("II. PROGRAM SEMESTER (PROMES) — SEMESTER GANJIL (JULI – DESEMBER)", "ganjil", BULAN_GANJIL, agendaGanjil, cacheFitGanjil, jpInput, true) +
    "<br/>" +
    renderTabelPromesHTML("III. PROGRAM SEMESTER (PROMES) — SEMESTER GENAP (JANUARI – JUNI)", "genap", BULAN_GENAP, agendaGenap, cacheFitGenap, jpInput, true) +
    "<br/>" +
    htmlRekap.replace(/class="[^"]*"/g, "");

  document.getElementById("btn-simpan-autofit-atp").disabled = !protaATPList.length;
  document.getElementById("btn-simpan-prota-arsip").disabled = false;
  document.getElementById("btn-word-prota").disabled = false;
}

async function simpanPenyesuaianProsemKeATP() {
  if (!cacheFitGanjil || !cacheFitGenap) return;
  const semuaAktif = [...cacheFitGanjil.tpAktif, ...cacheFitGenap.tpAktif];
  const semuaKeluar = [...cacheFitGanjil.tpDikeluarkan, ...cacheFitGenap.tpDikeluarkan];
  if (!confirm(`Simpan hasil penyesuaian JP ke database ATP (${semuaAktif.length} TP aktif${semuaKeluar.length ? `, ${semuaKeluar.length} TP akan dihapus` : ""})?`)) return;

  for (const tp of semuaAktif) {
    if (tp.alokasi_jp !== tp.alokasi_jp_awal) {
      await supabaseClient.from("atp_tp").update({ alokasi_jp: tp.alokasi_jp }).eq("id", tp.id);
    }
  }
  for (const tp of semuaKeluar) {
    await supabaseClient.from("atp_tp").delete().eq("id", tp.id);
  }
  showToast("Penyesuaian JP Prosem berhasil disimpan ke ATP!");
  await onSelectProtaMapel();
}

async function simpanProtaPromesArsip() {
  if (!cacheProtaHTML) return showToast("Belum ada Prota & Promes yang ditampilkan.", "error");
  const mapelId = document.getElementById("prota-mapel-id").value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  const { error } = await supabaseClient.from("dokumen_perangkat").insert([
    {
      user_id: currentUser.id,
      mapel_id: mapelId,
      jenis_dokumen: "PROTA_PROMES",
      judul_dokumen: `Prota & Promes ${mapelObj?.nama_mapel || ""} (${mapelObj?.tahun_ajaran || "2026/2027"})`.trim(),
      konten_html: cacheProtaHTML,
    },
  ]);
  if (error) return showToast(error.message, "error");
  showToast("Prota & Promes berhasil disimpan ke Arsip Dokumen!");
}

function downloadProtaPromesWord() {
  if (!cacheProtaHTML) return;
  const mapelId = document.getElementById("prota-mapel-id").value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  const fullHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><style>
      @page { size: landscape; margin: 1.2cm; }
      body{font-family:'Calibri',Arial,sans-serif;font-size:10pt}
      table{width:100%;border-collapse:collapse;margin:6px 0}
      th,td{border:1px solid #333;padding:3px 4px;font-size:8.5pt}
    </style></head>
    <body>${buildKopHTML()}${cacheProtaHTML}${buildSignatureHTML()}</body></html>`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", fullHtml], { type: "application/msword" }));
  a.download = `Prota_Promes_${(mapelObj?.nama_mapel || "Mapel").replace(/\s+/g, "_")}.doc`;
  a.click();
}

// =========================================================================
// SUBMENU 6: MODUL AJAR / RPP PEMBELAJARAN MENDALAM (LK 2 & LK 3, TANPA POIN)
// =========================================================================
function renderChecklistKesiapanLK() {
  const box = document.getElementById("modul-checklist-lk");
  if (!box) return;
  box.innerHTML = INDIKATOR_VERIFIKASI_LK.map(
    (teks, idx) => `
    <label class="flex items-start gap-2 bg-white border border-emerald-100 rounded-lg p-2 cursor-pointer">
      <input type="checkbox" class="mt-0.5 modul-cek-lk" data-idx="${idx}" checked />
      <span>${escapeHTML(teks)}</span>
    </label>`
  ).join("");
}

async function muatTPUntukModulAjar() {
  const mapelId = document.getElementById("modul-mapel").value;
  const selTP = document.getElementById("modul-tp");
  selTP.innerHTML = `<option value="">-- Pilih Kode TP --</option>`;
  if (!mapelId) {
    document.getElementById("modul-jp-minggu").value = "";
    updateRingkasanMenitModul();
    return;
  }

  const jpInfo = ambilJPPerMingguGuru(mapelId);
  document.getElementById("modul-jp-minggu").value = jpInfo.jp > 0 ? jpInfo.jp : "";

  const { data: atpData, error } = await supabaseClient
    .from("atp_tp")
    .select("*")
    .eq("mapel_id", mapelId)
    .order("urutan", { ascending: true });

  if (error) return showToast("Gagal memuat ATP: " + error.message, "error");
  atpList = atpData || [];
  selTP.innerHTML =
    `<option value="">-- Pilih Kode TP --</option>` +
    atpList
      .map(
        (tp) =>
          `<option value="${tp.id}">[${escapeHTML(tp.kode_tp || "TP")}] (${escapeHTML(tp.semester || "-")}, ${tp.alokasi_jp || "-"} JP) — ${escapeHTML((tp.topik_materi || tp.tujuan_pembelajaran || "").slice(0, 70))}</option>`
      )
      .join("");
  updateRingkasanMenitModul();
}

function terapkanTPKeFormModul() {
  const tpId = document.getElementById("modul-tp").value;
  const tp = atpList.find((x) => String(x.id) === String(tpId));
  if (!tp) return;
  document.getElementById("modul-alokasi-jp").value = tp.alokasi_jp || "";
  document.getElementById("modul-model").value = tp.strategi_model || "";
  document.getElementById("modul-metode").value = tp.metode_pembelajaran || "";
  hitungUlangPertemuanModul();
}

function hitungUlangPertemuanModul() {
  const totalJP = Number(document.getElementById("modul-alokasi-jp").value) || 0;
  const jpPerMgg = Number(document.getElementById("modul-jp-minggu").value) || 0;
  const elPertemuan = document.getElementById("modul-pertemuan");
  if (totalJP > 0 && jpPerMgg > 0) {
    elPertemuan.value = Math.max(1, Math.ceil(totalJP / jpPerMgg));
  }
  updateRingkasanMenitModul();
}

function updateRingkasanMenitModul() {
  const el = document.getElementById("modul-ringkasan-waktu");
  const totalJP = Number(document.getElementById("modul-alokasi-jp").value) || Number(document.getElementById("modul-jp-minggu").value) || 0;
  const jmlPertemuan = Number(document.getElementById("modul-pertemuan").value) || 1;
  const menitPerJP = Number(document.getElementById("modul-menit-jp").value) || 45;
  if (totalJP <= 0) {
    el.textContent = "Total waktu pembelajaran akan dihitung otomatis dari Total JP TP x Menit/JP dibagi Jumlah Pertemuan.";
    return;
  }
  const totalMenit = totalJP * menitPerJP;
  const perPertemuan = Math.round(totalMenit / Math.max(1, jmlPertemuan));
  el.textContent = `Perhitungan waktu otomatis: ${totalJP} JP x ${menitPerJP} menit = ${totalMenit} menit (${jmlPertemuan} pertemuan @ +/-${perPertemuan} menit/pertemuan).`;
}

async function prosesGenerateModulAjar() {
  const mapelId = document.getElementById("modul-mapel").value;
  const tpId = document.getElementById("modul-tp").value;
  const jpPerMinggu = Number(document.getElementById("modul-jp-minggu").value) || 0;
  const alokasiJPTP = Number(document.getElementById("modul-alokasi-jp").value) || 0;
  const jumlahPertemuan = Number(document.getElementById("modul-pertemuan").value) || 0;
  const menitPerJP = Number(document.getElementById("modul-menit-jp").value) || 45;

  if (!mapelId) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");
  if (alokasiJPTP <= 0 && jpPerMinggu <= 0) {
    return showToast("Isi JP per minggu atau Total JP TP sesuai rencana mengajar Anda.", "error");
  }

  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  const tpObj = atpList.find((x) => String(x.id) === String(tpId));
  const dimensiDPL = Array.from(document.querySelectorAll(".modul-dpl:checked")).map((c) => c.value);
  const namaGuruProfil = currentUser?.user_metadata?.full_name || currentUser?.email || "";

  const btn = document.getElementById("btn-generate-modul");
  const teksAsli = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Menyusun Modul Ajar...";

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "MODUL_AJAR",
        namaSekolah: profilData?.nama_sekolah || "",
        namaGuru: namaGuruProfil,
        nipGuru: profilData?.nip_guru || "",
        tahunAjaran: mapelObj?.tahun_ajaran || "2026/2027",
        semester: tpObj?.semester || "Ganjil",
        mapel: mapelObj?.nama_mapel || "",
        fase: mapelObj?.fase || "",
        kelas: mapelObj?.kelas || "",
        jpPerMinggu,
        alokasiJPTP: alokasiJPTP || jpPerMinggu,
        jumlahPertemuan,
        menitPerJP,
        kodeTP: tpObj?.kode_tp || "",
        elemen: tpObj?.elemen || "",
        cpElemen: tpObj?.capaian_pembelajaran || "",
        tujuanPembelajaran: tpObj?.tujuan_pembelajaran || "",
        topik: tpObj?.topik_materi || document.getElementById("modul-catatan").value,
        strategiModel: document.getElementById("modul-model").value,
        metodePembelajaran: document.getElementById("modul-metode").value,
        dimensiDPL,
        referensiCP: mapelObj?.isi_cp || "",
        detail: document.getElementById("modul-catatan").value,
      }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal menyusun Modul Ajar.");

    cacheHasilModulHTML = data.result || "";
    cacheModulJudul = `Modul Ajar ${tpObj?.kode_tp || mapelObj?.nama_mapel || ""} - ${tpObj?.topik_materi || "PM"}`.trim();
    document.getElementById("modul-hasil-preview").innerHTML = cacheHasilModulHTML;
    document.getElementById("modul-hasil-wrap").classList.remove("hidden");
    document.getElementById("btn-simpan-modul").classList.remove("hidden");
    document.getElementById("btn-word-modul").classList.remove("hidden");
    renderChecklistKesiapanLK();
    showToast("Modul Ajar siap diverifikasi berhasil dibuat!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = teksAsli;
  }
}

async function simpanModulAjarKeDB() {
  if (!cacheHasilModulHTML) return showToast("Belum ada Modul Ajar yang dihasilkan.", "error");
  const mapelId = document.getElementById("modul-mapel").value;
  const { error } = await supabaseClient.from("dokumen_perangkat").insert([
    {
      user_id: currentUser.id,
      mapel_id: mapelId,
      jenis_dokumen: "MODUL_AJAR",
      judul_dokumen: cacheModulJudul,
      konten_html: cacheHasilModulHTML,
    },
  ]);
  if (error) return showToast("Gagal menyimpan ke database: " + error.message, "error");
  showToast("Modul Ajar berhasil disimpan ke Arsip Dokumen!");
  fetchArsip();
}

function downloadWordModulAjar() {
  if (!cacheHasilModulHTML) return;
  const fullHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><style>
      body{font-family:'Times New Roman',serif;font-size:11pt;line-height:1.4}
      table{width:100%;border-collapse:collapse;margin:8px 0}
      th,td{border:1px solid #000;padding:5px;vertical-align:top;font-size:10pt}
      th{background:#f1f5f9;font-weight:bold}
      h3{text-align:center;margin-bottom:8px}
    </style></head>
    <body>${buildKopHTML()}${cacheHasilModulHTML}${buildSignatureHTML()}</body></html>`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", fullHtml], { type: "application/msword" }));
  a.download = `${cacheModulJudul.replace(/[^\w\-]+/g, "_")}.doc`;
  a.click();
}

// =========================================================================
// ARSIP DOKUMEN (RPE, PROTA/PROMES, MODUL AJAR)
// =========================================================================
async function fetchArsip() {
  const { data } = await supabaseClient.from("dokumen_perangkat").select("*").order("created_at", { ascending: false });
  arsipList = data || [];
  const box = document.getElementById("arsip-list");
  if (!box) return;
  if (!arsipList.length) {
    box.innerHTML = `<div class="col-span-full bg-white p-8 rounded-2xl border border-dashed border-slate-300 text-center text-sm text-slate-400">Belum ada dokumen tersimpan di arsip.</div>`;
    return;
  }
  box.innerHTML = arsipList
    .map(
      (d) => `
    <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-3">
      <div>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">${escapeHTML(d.jenis_dokumen || "DOKUMEN")}</span>
        <h3 class="text-sm font-bold text-slate-900 mt-1.5">${escapeHTML(d.judul_dokumen || "Dokumen")}</h3>
      </div>
      <div class="flex gap-2">
        <button type="button" onclick="bukaArsip('${d.id}')" class="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold">Lihat / Unduh</button>
        <button type="button" onclick="hapusArsip('${d.id}')" class="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-semibold">Hapus</button>
      </div>
    </div>`
    )
    .join("");
}

function bukaArsip(id) {
  const d = arsipList.find((x) => x.id === id);
  if (!d) return;
  cacheArsipAktif = d;
  document.getElementById("arsip-modal-title").textContent = d.judul_dokumen || "Pratinjau Dokumen";
  document.getElementById("arsip-modal-body").innerHTML = d.konten_html || "";
  document.getElementById("arsip-modal").classList.remove("hidden");
  lucide.createIcons();
}

function closeArsipModal() {
  document.getElementById("arsip-modal").classList.add("hidden");
}

function downloadArsipWord() {
  if (!cacheArsipAktif) return;
  const fullHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><style>
      body{font-family:'Times New Roman',serif;font-size:11pt;line-height:1.4}
      table{width:100%;border-collapse:collapse;margin:8px 0}
      th,td{border:1px solid #000;padding:5px;vertical-align:top;font-size:9.5pt}
      th{background:#f1f5f9;font-weight:bold}
    </style></head>
    <body>${buildKopHTML()}${cacheArsipAktif.konten_html || ""}${buildSignatureHTML()}</body></html>`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", fullHtml], { type: "application/msword" }));
  a.download = `${(cacheArsipAktif.judul_dokumen || "Dokumen").replace(/[^\w\-]+/g, "_")}.doc`;
  a.click();
}

async function hapusArsip(id) {
  if (!confirm("Hapus dokumen arsip ini?")) return;
  await supabaseClient.from("dokumen_perangkat").delete().eq("id", id);
  fetchArsip();
}

// =========================================================================
// HELPER KOP, TANDA TANGAN, DAN EXPORT WORD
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

function downloadATPWord() {
  const mapelId = document.getElementById("atp-mapel-id").value;
  const mapelObj = mapelList.find((m) => m.id === mapelId);
  if (!mapelObj || !atpList.length) return;

  const flowHtml =
    `<p style="background:#f8fafc;border:1px solid #94a3b8;padding:10px;font-size:10.5pt;">` +
    atpList.map((x) => `<strong>[${escapeHTML(x.kode_tp)}]</strong> ${escapeHTML(x.topik_materi)} (${escapeHTML(x.semester)}, ${x.alokasi_jp} JP)`).join(" &rarr; ") +
    `</p>`;
  const rowsHtml = atpList
    .map(
      (item) => `<tr>
      <td>${escapeHTML(item.elemen || "-")}</td>
      <td>${escapeHTML(item.capaian_pembelajaran || "-")}</td>
      <td><strong>${escapeHTML(item.kode_tp)}</strong> (${escapeHTML(item.level_solo || "-")})<br>${escapeHTML(item.tujuan_pembelajaran)}</td>
      <td>${escapeHTML(item.topik_materi)}</td>
      <td>${escapeHTML(item.strategi_model || "-")}</td>
      <td>${escapeHTML(item.metode_pembelajaran || "-")}</td>
      <td style="text-align:center;">${item.alokasi_jp} JP<br><em>(${escapeHTML(item.semester)})</em></td>
    </tr>`
    )
    .join("");
  const totalJP = atpList.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const docBody = `
    <h3 style="text-align:center;margin-bottom:4px;">ALUR TUJUAN PEMBELAJARAN (ATP)</h3>
    <table style="width:100%;border:none;margin-bottom:10px;">
      <tr><td style="border:none;width:22%;"><strong>Mata Pelajaran</strong></td><td style="border:none;">: ${escapeHTML(mapelObj.nama_mapel)}</td></tr>
      <tr><td style="border:none;"><strong>Fase / Kelas</strong></td><td style="border:none;">: ${escapeHTML(mapelObj.fase)} / ${escapeHTML(mapelObj.kelas)}</td></tr>
      <tr><td style="border:none;"><strong>Tahun Ajaran</strong></td><td style="border:none;">: ${escapeHTML(mapelObj.tahun_ajaran || "2026/2027")} (Total: ${totalJP} JP)</td></tr>
    </table>
    <h4>I. VISUAL ALUR TUJUAN PEMBELAJARAN (LINIER 1 FASE)</h4>${flowHtml}
    <h4>II. LAMPIRAN MATRIKS RINCIAN ALUR TUJUAN PEMBELAJARAN</h4>
    <table><thead><tr><th>Elemen</th><th>Capaian Pembelajaran (CP)</th><th>Kode &amp; TP</th><th>Materi</th><th>Model Pembelajaran</th><th>Metode</th><th>Alokasi</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
  const fullHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><style>@page{size:landscape;margin:1.5cm}body{font-family:'Times New Roman',serif;font-size:10.5pt}table{width:100%;border-collapse:collapse}th,td{border:1px solid #000;padding:5px;font-size:9.5pt}th{background:#f1f5f9;text-align:center}</style></head>
    <body>${buildKopHTML()}${docBody}${buildSignatureHTML()}</body></html>`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", fullHtml], { type: "application/msword" }));
  a.download = `ATP_${mapelObj.nama_mapel.replace(/\s+/g, "_")}.doc`;
  a.click();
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

function resetFilterBulanJurnal() {
  document.getElementById("filter-bulan").value = "";
  renderJurnalTable();
}

function renderJurnalTable() {
  const list = getFilteredJurnal();
  const tbody = document.getElementById("jurnal-tbody");
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-6 text-center text-slate-400">Belum ada data jurnal.</td></tr>`;
    return;
  }
  tbody.innerHTML = list
    .map(
      (j) => `
    <tr>
      <td class="p-2.5">${escapeHTML(j.tanggal)}</td>
      <td class="p-2.5">${escapeHTML(j.jam_ke)}</td>
      <td class="p-2.5 font-semibold">${escapeHTML(j.kelas)}</td>
      <td class="p-2.5">${escapeHTML(j.mata_pelajaran)}</td>
      <td class="p-2.5">${escapeHTML(j.materi)} ${j.foto_url ? `<a href="${escapeHTML(j.foto_url)}" target="_blank" class="text-blue-600 underline ml-1">[Foto]</a>` : ""}</td>
      <td class="p-2.5">${escapeHTML(j.kehadiran)}</td>
      <td class="p-2.5">${escapeHTML(j.refleksi || "-")}</td>
      <td class="p-2.5 no-print">
        <button type="button" onclick="editJurnal('${j.id}')" class="text-amber-600 hover:underline mr-2">Edit</button>
        <button type="button" onclick="deleteJurnal('${j.id}')" class="text-red-600 hover:underline">Hapus</button>
      </td>
    </tr>`
    )
    .join("");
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
  const rows = [
    ["Tanggal", "Jam", "Kelas", "Mapel", "Materi", "Kehadiran", "Refleksi"],
    ...list.map((j) => [j.tanggal, j.jam_ke, j.kelas, j.mata_pelajaran, j.materi, j.kehadiran, j.refleksi || ""]),
  ];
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
  (data || []).forEach((a) => {
    absensiMap[a.siswa_id] = a.status;
  });
  renderAbsensiTable();
}

function renderAbsensiTable() {
  const fk = document.getElementById("absensi-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  document.getElementById("absensi-tbody").innerHTML = list
    .map((s, idx) => {
      const st = absensiMap[s.id] || "Hadir";
      return `<tr>
      <td class="p-2.5">${idx + 1}</td>
      <td class="p-2.5 font-semibold">${escapeHTML(s.kelas)}</td>
      <td class="p-2.5">${escapeHTML(s.nama_siswa)}</td>
      <td class="p-2.5 space-x-1">
        ${["Hadir", "Sakit", "Izin", "Alpa"].map((opt) => `<button type="button" onclick="setAbsensi('${s.id}','${opt}')" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold ${st === opt ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"}">${opt}</button>`).join("")}
      </td>
    </tr>`;
    })
    .join("");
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
  (data || []).forEach((n) => {
    nilaiMap[n.siswa_id] = n;
  });
  renderNilaiTable();
}

function renderNilaiTable() {
  const fk = document.getElementById("nilai-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  document.getElementById("nilai-tbody").innerHTML = list
    .map((s, idx) => {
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
      <td class="p-2.5 text-center"><button type="button" onclick="saveNilai('${s.id}')" class="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold">Simpan</button></td>
    </tr>`;
    })
    .join("");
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
  const rows = [
    ["No", "Kelas", "Nama", "Tugas", "UH", "STS", "SAS", "Rata-rata"],
    ...list.map((s, i) => {
      const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
      const avg = ((Number(n.nilai_tugas) + Number(n.nilai_uh) + Number(n.nilai_sts) + Number(n.nilai_sas)) / 4).toFixed(1);
      return [i + 1, s.kelas, s.nama_siswa, n.nilai_tugas, n.nilai_uh, n.nilai_sts, n.nilai_sas, avg];
    }),
  ];
  const csv = "\uFEFF" + rows.map((r) => r.join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = "Leger_Nilai.csv";
  a.click();
}
