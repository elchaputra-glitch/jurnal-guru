// =========================================================================
// KONFIGURASI SUPABASE
// =========================================================================
const SUPABASE_URL = "https://rvcqszgjcyvftuxuirsl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ2Y3FzemdqY3l2ZnR1eHVpcnNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NjUyMzksImV4cCI6MjExMjA0MTIzOX0.7z7VrwMd0VvBGtVG-UA4zC4yN0i7f0_4nzrC-jMRiPk";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

// State Global
let currentUser = null;
let authMode = "login";
let jurnalData = [];
let siswaData = [];
let absensiMap = {};
let nilaiMap = {};
let cpData = [];
let uploadedCPFileName = "";

// =========================================================================
// INISIALISASI
// =========================================================================
document.addEventListener("DOMContentLoaded", async () => {
  lucide.createIcons();
  setDefaultDates();

  const { data: { session } } = await supabaseClient.auth.getSession();
  handleAuthStateChange(session);

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    handleAuthStateChange(session);
  });
});

function setDefaultDates() {
  const today = new Date().toISOString().split("T")[0];
  document.getElementById("jurnal-tanggal").value = today;
  document.getElementById("absensi-tanggal").value = today;
  document.getElementById("filter-bulan").value = today.slice(0, 7);
}

function showToast(message, type = "success") {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = `fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-white text-sm font-medium ${
    type === "error" ? "bg-red-600" : "bg-slate-900"
  }`;
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 3500);
}

// =========================================================================
// AUTHENTICATION & NAVIGASI SIDEBAR
// =========================================================================
function switchAuthMode(mode) {
  authMode = mode;
  const tabLogin = document.getElementById("tab-login");
  const tabRegister = document.getElementById("tab-register");
  const namaField = document.getElementById("nama-field");
  const submitBtn = document.getElementById("auth-submit-btn").querySelector("span");

  if (mode === "login") {
    tabLogin.className = "py-2 text-sm font-semibold rounded-md bg-white text-emerald-700 shadow-sm transition";
    tabRegister.className = "py-2 text-sm font-semibold rounded-md text-slate-600 hover:text-slate-900 transition";
    namaField.classList.add("hidden");
    submitBtn.textContent = "Masuk ke Dasbor";
  } else {
    tabRegister.className = "py-2 text-sm font-semibold rounded-md bg-white text-emerald-700 shadow-sm transition";
    tabLogin.className = "py-2 text-sm font-semibold rounded-md text-slate-600 hover:text-slate-900 transition";
    namaField.classList.remove("hidden");
    submitBtn.textContent = "Daftar Akun Guru";
  }
}

document.getElementById("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const nama = document.getElementById("auth-nama").value.trim();

  try {
    if (authMode === "register") {
      if (!nama) throw new Error("Isi nama lengkap & gelar Anda.");
      const { error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { full_name: nama } },
      });
      if (error) throw error;
      showToast("Pendaftaran berhasil!");
    } else {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      showToast("Berhasil masuk.");
    }
  } catch (err) {
    showToast(err.message, "error");
  }
});

async function handleAuthStateChange(session) {
  const authSection = document.getElementById("auth-section");
  const appSection = document.getElementById("app-section");

  if (session && session.user) {
    currentUser = session.user;
    authSection.classList.add("hidden");
    appSection.classList.remove("hidden");

    const namaGuru = currentUser.user_metadata?.full_name || currentUser.email;
    document.getElementById("user-display-name").textContent = namaGuru;
    document.getElementById("welcome-name").textContent = namaGuru.split(",")[0];
    document.getElementById("print-nama-guru").textContent = namaGuru;
    document.getElementById("print-ttd-guru").textContent = `( ${namaGuru} )`;

    await Promise.all([fetchProfil(), fetchJurnal(), fetchSiswa(), fetchCP()]);
    await Promise.all([fetchAbsensi(), fetchNilai()]);
  } else {
    currentUser = null;
    authSection.classList.remove("hidden");
    appSection.classList.add("hidden");
  }
}

async function handleLogout() {
  await supabaseClient.auth.signOut();
  showToast("Anda telah keluar.");
}

function toggleSidebar() {
  document.getElementById("sidebar").classList.toggle("-translate-x-full");
  document.getElementById("sidebar-backdrop").classList.toggle("hidden");
}

function switchView(viewName) {
  document.querySelectorAll(".view-section").forEach((el) => el.classList.add("hidden"));
  document.getElementById(`view-${viewName}`).classList.remove("hidden");

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.className = "nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50";
  });
  const activeNav = document.getElementById(`nav-${viewName}`);
  if (activeNav) {
    activeNav.className = "nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold bg-emerald-50 text-emerald-700";
  }

  if (window.innerWidth < 1024) {
    document.getElementById("sidebar").classList.add("-translate-x-full");
    document.getElementById("sidebar-backdrop").classList.add("hidden");
  }
  lucide.createIcons();
}

function quickAI(jenisDokumen) {
  switchView("ai");
  document.getElementById("ai-jenis").value = jenisDokumen;
}

// =========================================================================
// 1. PROFIL & KOP SURAT SEKOLAH
// =========================================================================
async function fetchProfil() {
  const { data } = await supabaseClient.from("profil_sekolah").select("*").single();
  if (data) {
    document.getElementById("prof-sekolah").value = data.nama_sekolah || "";
    document.getElementById("prof-alamat").value = data.alamat_sekolah || "";
    document.getElementById("prof-nip-guru").value = data.nip_guru || "";
    document.getElementById("prof-kepsek").value = data.nama_kepsek || "";
    document.getElementById("prof-nip-kepsek").value = data.nip_kepsek || "";

    document.getElementById("user-school-display").textContent = data.nama_sekolah || "Atur Kop Surat";
    document.getElementById("stat-kop").textContent = data.nama_sekolah || "Belum Diatur";
    document.getElementById("print-kop-sekolah").textContent = data.nama_sekolah || "NAMA SEKOLAH";
    document.getElementById("print-kop-alamat").textContent = data.alamat_sekolah || "";
    document.getElementById("print-nip-guru").textContent = data.nip_guru || "-";
    document.getElementById("print-ttd-nip-guru").textContent = data.nip_guru || "-";
    document.getElementById("print-ttd-kepsek").textContent = `( ${data.nama_kepsek || "Kepala Sekolah"} )`;
    document.getElementById("print-nip-kepsek").textContent = data.nip_kepsek || "-";
  }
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
  };
  const { error } = await supabaseClient.from("profil_sekolah").upsert(payload);
  if (error) return showToast(error.message, "error");
  showToast("Kop surat berhasil disimpan!");
  fetchProfil();
});

// =========================================================================
// 2. JURNAL MENGAJAR
// =========================================================================
async function fetchJurnal() {
  const { data, error } = await supabaseClient
    .from("jurnal_mengajar")
    .select("*")
    .order("tanggal", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) return showToast(error.message, "error");
  jurnalData = data || [];
  document.getElementById("stat-total-jurnal").textContent = jurnalData.length;
  renderJurnalTable();
  renderRecentJurnal();
}

function renderRecentJurnal() {
  const container = document.getElementById("recent-jurnal-list");
  if (jurnalData.length === 0) {
    container.innerHTML = `<p class="text-sm text-slate-400">Belum ada jurnal yang dicatat.</p>`;
    return;
  }
  container.innerHTML = jurnalData.slice(0, 4).map((j) => `
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
      <div>
        <p class="text-sm font-bold text-slate-800">${escapeHTML(j.mata_pelajaran)} — ${escapeHTML(j.kelas)}</p>
        <p class="text-xs text-slate-600 mt-0.5">${escapeHTML(j.materi)}</p>
      </div>
      <span class="text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg whitespace-nowrap">${formatTanggalIndo(j.tanggal)}</span>
    </div>
  `).join("");
}

function getFilteredJurnal() {
  const filterBulan = document.getElementById("filter-bulan").value;
  if (!filterBulan) return jurnalData;
  return jurnalData.filter((item) => item.tanggal.startsWith(filterBulan));
}

function renderJurnalTable() {
  const tbody = document.getElementById("jurnal-tbody");
  const filtered = getFilteredJurnal();

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" class="py-8 text-center text-slate-400">Belum ada data jurnal pada periode ini.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map((item, idx) => `
    <tr class="hover:bg-slate-50">
      <td class="py-3 px-3 text-slate-500">${idx + 1}</td>
      <td class="py-3 px-3 font-medium whitespace-nowrap">${formatTanggalIndo(item.tanggal)}</td>
      <td class="py-3 px-3 whitespace-nowrap">${escapeHTML(item.jam_ke)}</td>
      <td class="py-3 px-3 font-semibold text-emerald-700 whitespace-nowrap">${escapeHTML(item.kelas)}</td>
      <td class="py-3 px-3">${escapeHTML(item.mata_pelajaran)}</td>
      <td class="py-3 px-3">${escapeHTML(item.materi)}</td>
      <td class="py-3 px-3 text-xs">${escapeHTML(item.kehadiran)}</td>
      <td class="py-3 px-3 text-xs text-slate-600">${escapeHTML(item.refleksi || "-")}</td>
      <td class="py-3 px-3 text-center whitespace-nowrap no-print">
        <button onclick="editJurnal('${item.id}')" class="p-1.5 text-amber-600 hover:bg-amber-50 rounded-md"><i data-lucide="pencil" class="w-4 h-4"></i></button>
        <button onclick="deleteJurnal('${item.id}')" class="p-1.5 text-red-600 hover:bg-red-50 rounded-md"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
      </td>
    </tr>
  `).join("");
  lucide.createIcons();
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
    refleksi: document.getElementById("jurnal-refleksi").value.trim(),
  };

  const { error } = id
    ? await supabaseClient.from("jurnal_mengajar").update(payload).eq("id", id)
    : await supabaseClient.from("jurnal_mengajar").insert([payload]);

  if (error) return showToast(error.message, "error");
  showToast(id ? "Jurnal diperbarui." : "Jurnal disimpan.");
  resetJurnalForm();
  fetchJurnal();
});

function editJurnal(id) {
  const item = jurnalData.find((j) => j.id === id);
  if (!item) return;
  document.getElementById("jurnal-id").value = item.id;
  document.getElementById("jurnal-tanggal").value = item.tanggal;
  document.getElementById("jurnal-jam").value = item.jam_ke;
  document.getElementById("jurnal-kelas").value = item.kelas;
  document.getElementById("jurnal-mapel").value = item.mata_pelajaran;
  document.getElementById("jurnal-materi").value = item.materi;
  document.getElementById("jurnal-kehadiran").value = item.kehadiran;
  document.getElementById("jurnal-refleksi").value = item.refleksi || "";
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
  const { error } = await supabaseClient.from("jurnal_mengajar").delete().eq("id", id);
  if (error) return showToast(error.message, "error");
  showToast("Jurnal dihapus.");
  fetchJurnal();
}

function exportToCSV() {
  const data = getFilteredJurnal();
  if (!data.length) return showToast("Tidak ada data untuk diexport.", "error");
  const headers = ["No", "Tanggal", "Jam Ke", "Kelas", "Mata Pelajaran", "Materi", "Kehadiran", "Refleksi"];
  const rows = data.map((i, idx) => [
    idx + 1,
    i.tanggal,
    `"${i.jam_ke}"`,
    `"${i.kelas}"`,
    `"${i.mata_pelajaran}"`,
    `"${i.materi}"`,
    `"${i.kehadiran}"`,
    `"${i.refleksi || ""}"`,
  ]);
  const csv = "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  link.download = `Jurnal_Mengajar_${document.getElementById("filter-bulan").value || "Semua"}.csv`;
  link.click();
}

function printLaporanPDF() {
  const fb = document.getElementById("filter-bulan").value;
  document.getElementById("print-periode").textContent = fb || "Semua Periode";
  window.print();
}

// =========================================================================
// 3. DATA SISWA & ABSENSI
// =========================================================================
async function fetchSiswa() {
  const { data } = await supabaseClient.from("data_siswa").select("*").order("kelas").order("nama_siswa");
  siswaData = data || [];

  const kelasUnik = [...new Set(siswaData.map((s) => s.kelas))];
  document.getElementById("stat-total-siswa").textContent = siswaData.length;
  document.getElementById("stat-total-kelas").textContent = `Dari ${kelasUnik.length} kelas terdaftar`;

  const optionsHTML = `<option value="">Semua Kelas</option>` + kelasUnik.map((k) => `<option value="${escapeHTML(k)}">${escapeHTML(k)}</option>`).join("");
  document.getElementById("absensi-filter-kelas").innerHTML = optionsHTML;
  document.getElementById("nilai-filter-kelas").innerHTML = optionsHTML;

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
  showToast("Siswa ditambahkan.");
  fetchSiswa();
});

async function deleteSiswa(id) {
  if (!confirm("Hapus data siswa ini beserta riwayat nilai/absensinya?")) return;
  await supabaseClient.from("data_siswa").delete().eq("id", id);
  fetchSiswa();
}

async function fetchAbsensi() {
  const tgl = document.getElementById("absensi-tanggal").value;
  const { data } = await supabaseClient.from("absensi_siswa").select("*").eq("tanggal", tgl);
  absensiMap = {};
  (data || []).forEach((row) => {
    absensiMap[row.siswa_id] = row.status;
  });
  renderAbsensiTable();
}

function renderAbsensiTable() {
  const tbody = document.getElementById("absensi-tbody");
  const filterKelas = document.getElementById("absensi-filter-kelas").value;
  const list = filterKelas ? siswaData.filter((s) => s.kelas === filterKelas) : siswaData;

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="py-8 text-center text-slate-400">Belum ada data siswa. Tambahkan siswa di panel kiri.</td></tr>`;
    return;
  }

  const statuses = [
    { code: "H", label: "Hadir", color: "emerald" },
    { code: "S", label: "Sakit", color: "amber" },
    { code: "I", label: "Izin", color: "blue" },
    { code: "A", label: "Alpa", color: "red" },
  ];

  tbody.innerHTML = list.map((s) => {
    const current = absensiMap[s.id] || "";
    const buttons = statuses.map((st) => {
      const active = current === st.label;
      const cls = active
        ? `bg-${st.color}-600 text-white border-${st.color}-600`
        : `bg-white text-slate-600 border-slate-300 hover:bg-slate-50`;
      return `<button onclick="setAbsensi('${s.id}', '${st.label}')" class="w-8 h-8 rounded-lg border text-xs font-bold transition ${cls}">${st.code}</button>`;
    }).join(" ");

    return `
      <tr>
        <td class="py-2.5 px-3 font-semibold text-emerald-700">${escapeHTML(s.kelas)}</td>
        <td class="py-2.5 px-3 font-medium">${escapeHTML(s.nama_siswa)}</td>
        <td class="py-2.5 px-3 text-center space-x-1">${buttons}</td>
        <td class="py-2.5 px-3 text-center">
          <button onclick="deleteSiswa('${s.id}')" class="text-slate-400 hover:text-red-600"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
        </td>
      </tr>
    `;
  }).join("");
  lucide.createIcons();
}

async function setAbsensi(siswaId, status) {
  const tanggal = document.getElementById("absensi-tanggal").value;
  const { error } = await supabaseClient.from("absensi_siswa").upsert(
    { user_id: currentUser.id, siswa_id: siswaId, tanggal, status },
    { onConflict: "siswa_id,tanggal" }
  );
  if (error) return showToast(error.message, "error");
  absensiMap[siswaId] = status;
  fetchAbsensi();
}

// =========================================================================
// 4. REKAP NILAI / LEGER SISWA
// =========================================================================
async function fetchNilai() {
  const mapel = document.getElementById("nilai-mapel").value.trim() || "Mata Pelajaran Umum";
  const { data } = await supabaseClient.from("nilai_siswa").select("*").eq("mata_pelajaran", mapel);
  nilaiMap = {};
  (data || []).forEach((row) => {
    nilaiMap[row.siswa_id] = row;
  });
  renderNilaiTable();
}

function renderNilaiTable() {
  const tbody = document.getElementById("nilai-tbody");
  const filterKelas = document.getElementById("nilai-filter-kelas").value;
  const list = filterKelas ? siswaData.filter((s) => s.kelas === filterKelas) : siswaData;

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="py-8 text-center text-slate-400">Tambahkan data siswa terlebih dahulu di menu Absensi & Siswa.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map((s, idx) => {
    const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
    const avg = ((Number(n.nilai_tugas) + Number(n.nilai_uh) + Number(n.nilai_sts) + Number(n.nilai_sas)) / 4).toFixed(1);
    const avgColor = avg > 0 && avg < 75 ? "text-red-600 font-bold" : "text-slate-900 font-bold";

    return `
      <tr>
        <td class="py-2.5 px-3 text-slate-500">${idx + 1}</td>
        <td class="py-2.5 px-3 font-semibold text-emerald-700">${escapeHTML(s.kelas)}</td>
        <td class="py-2.5 px-3 font-medium">${escapeHTML(s.nama_siswa)}</td>
        <td class="py-2.5 px-3 text-center"><input type="number" id="nt-${s.id}" value="${n.nilai_tugas}" min="0" max="100" class="w-16 px-2 py-1 border rounded text-center text-sm" /></td>
        <td class="py-2.5 px-3 text-center"><input type="number" id="nu-${s.id}" value="${n.nilai_uh}" min="0" max="100" class="w-16 px-2 py-1 border rounded text-center text-sm" /></td>
        <td class="py-2.5 px-3 text-center"><input type="number" id="ns-${s.id}" value="${n.nilai_sts}" min="0" max="100" class="w-16 px-2 py-1 border rounded text-center text-sm" /></td>
        <td class="py-2.5 px-3 text-center"><input type="number" id="na-${s.id}" value="${n.nilai_sas}" min="0" max="100" class="w-16 px-2 py-1 border rounded text-center text-sm" /></td>
        <td class="py-2.5 px-3 text-center ${avgColor}">${avg}</td>
        <td class="py-2.5 px-3 text-center">
          <button onclick="saveNilai('${s.id}')" class="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Simpan</button>
        </td>
      </tr>
    `;
  }).join("");
}

async function saveNilai(siswaId) {
  const mapel = document.getElementById("nilai-mapel").value.trim() || "Mata Pelajaran Umum";
  const payload = {
    user_id: currentUser.id,
    siswa_id: siswaId,
    mata_pelajaran: mapel,
    nilai_tugas: Number(document.getElementById(`nt-${siswaId}`).value || 0),
    nilai_uh: Number(document.getElementById(`nu-${siswaId}`).value || 0),
    nilai_sts: Number(document.getElementById(`ns-${siswaId}`).value || 0),
    nilai_sas: Number(document.getElementById(`na-${siswaId}`).value || 0),
  };
  const { error } = await supabaseClient.from("nilai_siswa").upsert(payload, { onConflict: "siswa_id,mata_pelajaran" });
  if (error) return showToast(error.message, "error");
  showToast("Nilai tersimpan.");
  fetchNilai();
}

function exportNilaiCSV() {
  const filterKelas = document.getElementById("nilai-filter-kelas").value;
  const list = filterKelas ? siswaData.filter((s) => s.kelas === filterKelas) : siswaData;
  if (!list.length) return showToast("Belum ada data siswa.", "error");

  const mapel = document.getElementById("nilai-mapel").value.trim() || "Mapel";
  const headers = ["No", "Kelas", "Nama Siswa", "Tugas", "UH", "STS", "SAS", "Rata-rata"];
  const rows = list.map((s, idx) => {
    const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
    const avg = ((Number(n.nilai_tugas) + Number(n.nilai_uh) + Number(n.nilai_sts) + Number(n.nilai_sas)) / 4).toFixed(1);
    return [idx + 1, `"${s.kelas}"`, `"${s.nama_siswa}"`, n.nilai_tugas, n.nilai_uh, n.nilai_sts, n.nilai_sas, avg];
  });
  const csv = "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  link.download = `Leger_Nilai_${mapel.replace(/\s+/g, "_")}.csv`;
  link.click();
}

// =========================================================================
// 5. UPLOAD & KELOLA DOKUMEN CP MAPEL
// =========================================================================
async function handleCPFileUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  uploadedCPFileName = file.name;
  const statusEl = document.getElementById("cp-file-status");
  const textarea = document.getElementById("cp-isi");
  statusEl.textContent = `Membaca isi file "${file.name}"...`;

  try {
    const ext = file.name.split(".").pop().toLowerCase();
    let extractedText = "";

    if (ext === "txt") {
      extractedText = await file.text();
    } else if (ext === "docx") {
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.extractRawText({ arrayBuffer });
      extractedText = result.value;
    } else if (ext === "pdf") {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const maxPages = Math.min(pdf.numPages, 35);
      for (let i = 1; i <= maxPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        extractedText += content.items.map((item) => item.str).join(" ") + "\n\n";
      }
      if (pdf.numPages > 35) {
        showToast("PDF cukup panjang; 35 halaman pertama berhasil dibaca.", "success");
      }
    } else {
      throw new Error("Format file tidak didukung. Gunakan .pdf, .docx, atau .txt");
    }

    textarea.value = extractedText.trim();
    statusEl.textContent = `Berhasil membaca "${file.name}" (${textarea.value.length} karakter).`;
    showToast("Dokumen CP berhasil dibaca!");
  } catch (err) {
    statusEl.textContent = "Gagal membaca file. Silakan tempel teks CP secara manual.";
    showToast(err.message, "error");
  }
}

document.getElementById("cp-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id,
    mata_pelajaran: document.getElementById("cp-mapel").value.trim(),
    fase: document.getElementById("cp-fase").value,
    nama_file: uploadedCPFileName || "Input Teks Manual",
    isi_cp: document.getElementById("cp-isi").value.trim(),
  };

  const { error } = await supabaseClient.from("dokumen_cp").insert([payload]);
  if (error) return showToast(error.message, "error");

  showToast("Dokumen CP Mapel berhasil disimpan!");
  document.getElementById("cp-form").reset();
  uploadedCPFileName = "";
  document.getElementById("cp-file-status").textContent = "Bisa unggah potongan PDF/Word CP mapel saja, atau tempel teksnya langsung di bawah.";
  fetchCP();
});

async function fetchCP() {
  const { data } = await supabaseClient
    .from("dokumen_cp")
    .select("*")
    .order("created_at", { ascending: false });

  cpData = data || [];
  document.getElementById("stat-total-cp").textContent = cpData.length;
  renderCPList();
  populateAICPDropdown();
}

function renderCPList() {
  const container = document.getElementById("cp-list-container");
  if (!cpData.length) {
    container.innerHTML = `<p class="text-sm text-slate-400 py-8 text-center">Belum ada dokumen CP yang diunggah.</p>`;
    return;
  }

  container.innerHTML = cpData.map((cp) => `
    <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
      <div class="flex items-start justify-between gap-2">
        <div>
          <span class="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-bold">${escapeHTML(cp.fase)}</span>
          <h4 class="font-bold text-slate-900 mt-1">${escapeHTML(cp.mata_pelajaran)}</h4>
          <p class="text-[11px] text-slate-500">Sumber: ${escapeHTML(cp.nama_file || "-")}</p>
        </div>
        <div class="flex items-center gap-1.5">
          <button onclick="useCPInAI('${cp.id}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">
            Gunakan di AI →
          </button>
          <button onclick="deleteCP('${cp.id}')" class="p-1.5 text-slate-400 hover:text-red-600 rounded-lg">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
      <p class="text-xs text-slate-600 line-clamp-3 bg-white p-2.5 rounded-lg border border-slate-100">${escapeHTML(cp.isi_cp)}</p>
    </div>
  `).join("");
  lucide.createIcons();
}

function populateAICPDropdown() {
  const select = document.getElementById("ai-cp-select");
  select.innerHTML = `<option value="">-- Tanpa Dokumen CP (Umum) --</option>` +
    cpData.map((cp) => `<option value="${cp.id}">${escapeHTML(cp.mata_pelajaran)} (${escapeHTML(cp.fase)})</option>`).join("");
}

function onSelectCPForAI() {
  const selectedId = document.getElementById("ai-cp-select").value;
  const cp = cpData.find((c) => c.id === selectedId);
  if (cp) {
    document.getElementById("ai-mapel").value = cp.mata_pelajaran;
    document.getElementById("ai-kelas").value = cp.fase;
  }
}

function useCPInAI(cpId) {
  switchView("ai");
  document.getElementById("ai-cp-select").value = cpId;
  onSelectCPForAI();
  showToast("CP Mapel dipilih sebagai referensi AI!");
}

async function deleteCP(id) {
  if (!confirm("Hapus dokumen CP ini?")) return;
  const { error } = await supabaseClient.from("dokumen_cp").delete().eq("id", id);
  if (error) return showToast(error.message, "error");
  showToast("Dokumen CP dihapus.");
  fetchCP();
}

// =========================================================================
// 6. PERANGKAT AJAR AI
// =========================================================================
document.getElementById("ai-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-generate-ai");
  const output = document.getElementById("ai-output-container");

  const selectedCPId = document.getElementById("ai-cp-select").value;
  const selectedCP = cpData.find((c) => c.id === selectedCPId);

  const payload = {
    jenis: document.getElementById("ai-jenis").value,
    mapel: document.getElementById("ai-mapel").value.trim(),
    kelas: document.getElementById("ai-kelas").value.trim(),
    topik: document.getElementById("ai-topik").value.trim(),
    detail: document.getElementById("ai-detail").value.trim(),
    referensiCP: selectedCP ? selectedCP.isi_cp : "",
  };

  btn.disabled = true;
  btn.innerHTML = `<span>Sedang menyusun dokumen...</span>`;
  output.innerHTML = `<div class="py-16 text-center text-sm text-slate-500">AI sedang merancang dokumen sesuai CP Anda, mohon tunggu sebentar...</div>`;

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal memproses AI.");

    output.innerHTML = data.result;
    document.getElementById("btn-copy-ai").disabled = false;
    document.getElementById("btn-word-ai").disabled = false;
    showToast("Dokumen selesai dibuat!");
  } catch (err) {
    output.innerHTML = `<div class="p-4 rounded-xl bg-red-50 text-red-700 text-sm">${escapeHTML(err.message)}</div>`;
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Buat Dokumen Sekarang</span>`;
    lucide.createIcons();
  }
});

async function copyAIResult() {
  await navigator.clipboard.writeText(document.getElementById("ai-output-container").innerText);
  showToast("Teks disalin!");
}

function downloadWordDoc() {
  const content = document.getElementById("ai-output-container").innerHTML;
  const jenis = document.getElementById("ai-jenis").value;
  const mapel = document.getElementById("ai-mapel").value.trim() || "Dokumen";
  const html = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'><head><meta charset='utf-8'><style>body{font-family:'Times New Roman',serif;font-size:12pt}table{width:100%;border-collapse:collapse}th,td{border:1px solid #000;padding:6px}</style></head><body>${content}</body></html>`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", html], { type: "application/msword" }));
  link.download = `${jenis.replace(/\s+/g, "_")}_${mapel.replace(/\s+/g, "_")}.doc`;
  link.click();
}

// =========================================================================
// UTILITAS
// =========================================================================
function formatTanggalIndo(dateString) {
  if (!dateString) return "-";
  return new Date(dateString + "T00:00:00").toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function escapeHTML(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
