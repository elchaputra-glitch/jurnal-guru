// =========================================================================
// KONFIGURASI SUPABASE (Ganti dengan URL & Anon Key project Supabase Anda)
// =========================================================================
const SUPABASE_URL = "https://rvcqszgjcyvftuxuirsl.supabase.co/rest/v1/";
const SUPABASE_ANON_KEY = "sb_publishable_jYZ67CNJdwI_8B8txnL4FQ_y35l2qpH";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// State Global
let currentUser = null;
let authMode = "login"; // 'login' atau 'register'
let jurnalData = [];

// =========================================================================
// INISIALISASI APLIKASI & LUCIDE ICONS
// =========================================================================
document.addEventListener("DOMContentLoaded", async () => {
  lucide.createIcons();
  setDefaultDate();

  // Cek sesi login aktif
  const { data: { session } } = await supabaseClient.auth.getSession();
  handleAuthStateChange(session);

  // Listener perubahan status login/logout
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    handleAuthStateChange(session);
  });
});

function setDefaultDate() {
  const today = new Date().toISOString().split("T")[0];
  const dateInput = document.getElementById("jurnal-tanggal");
  if (dateInput) dateInput.value = today;

  // Set default filter bulan ke bulan berjalan
  const currentMonth = today.slice(0, 7);
  const filterBulan = document.getElementById("filter-bulan");
  if (filterBulan) filterBulan.value = currentMonth;
}

function showToast(message, type = "success") {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = `fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg text-white text-sm font-medium transition-all ${
    type === "error" ? "bg-red-600" : "bg-slate-900"
  }`;
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 3500);
}

// =========================================================================
// 1. SISTEM AUTHENTIKASI (LOGIN & REGISTER GURU)
// =========================================================================
function switchAuthMode(mode) {
  authMode = mode;
  const tabLogin = document.getElementById("tab-login");
  const tabRegister = document.getElementById("tab-register");
  const namaField = document.getElementById("nama-field");
  const submitBtn = document.getElementById("auth-submit-btn").querySelector("span");

  if (mode === "login") {
    tabLogin.className = "py-2 text-sm font-semibold rounded-md bg-white text-indigo-600 shadow-sm transition";
    tabRegister.className = "py-2 text-sm font-semibold rounded-md text-slate-600 hover:text-slate-900 transition";
    namaField.classList.add("hidden");
    submitBtn.textContent = "Masuk ke Aplikasi";
  } else {
    tabRegister.className = "py-2 text-sm font-semibold rounded-md bg-white text-indigo-600 shadow-sm transition";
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
  const btn = document.getElementById("auth-submit-btn");

  btn.disabled = true;
  btn.classList.add("opacity-60");

  try {
    if (authMode === "register") {
      if (!nama) throw new Error("Silakan isi nama lengkap beserta gelar Anda.");
      const { error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { full_name: nama } },
      });
      if (error) throw error;
      showToast("Pendaftaran berhasil! Selamat datang.");
    } else {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      showToast("Berhasil masuk.");
    }
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.classList.remove("opacity-60");
  }
});

function handleAuthStateChange(session) {
  const authSection = document.getElementById("auth-section");
  const appSection = document.getElementById("app-section");

  if (session && session.user) {
    currentUser = session.user;
    authSection.classList.add("hidden");
    appSection.classList.remove("hidden");

    const namaGuru = currentUser.user_metadata?.full_name || currentUser.email;
    document.getElementById("user-display-name").textContent = namaGuru;
    document.getElementById("print-nama-guru").textContent = namaGuru;
    document.getElementById("print-ttd-guru").textContent = `( ${namaGuru} )`;

    fetchJurnal();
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

// Navigasi Tab Utama
function switchMainTab(tab) {
  const viewJurnal = document.getElementById("view-jurnal");
  const viewAi = document.getElementById("view-ai");
  const navJurnal = document.getElementById("nav-jurnal");
  const navAi = document.getElementById("nav-ai");

  if (tab === "jurnal") {
    viewJurnal.classList.remove("hidden");
    viewAi.classList.add("hidden");
    navJurnal.className = "px-3 py-2 rounded-lg text-sm font-semibold bg-indigo-50 text-indigo-700 flex items-center gap-1.5";
    navAi.className = "px-3 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100 flex items-center gap-1.5";
  } else {
    viewJurnal.classList.add("hidden");
    viewAi.classList.remove("hidden");
    navAi.className = "px-3 py-2 rounded-lg text-sm font-semibold bg-indigo-50 text-indigo-700 flex items-center gap-1.5";
    navJurnal.className = "px-3 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100 flex items-center gap-1.5";
  }
}

// =========================================================================
// 2. FITUR JURNAL MENGAJAR (CRUD + EXPORT CSV & CETAK PDF)
// =========================================================================
async function fetchJurnal() {
  const { data, error } = await supabaseClient
    .from("jurnal_mengajar")
    .select("*")
    .order("tanggal", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    showToast("Gagal memuat jurnal: " + error.message, "error");
    return;
  }

  jurnalData = data || [];
  renderJurnalTable();
}

function getFilteredJurnal() {
  const filterBulan = document.getElementById("filter-bulan").value; // Format: YYYY-MM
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

  tbody.innerHTML = filtered
    .map(
      (item, index) => `
      <tr class="hover:bg-slate-50 transition">
        <td class="py-3 px-3 text-slate-500">${index + 1}</td>
        <td class="py-3 px-3 font-medium whitespace-nowrap">${formatTanggalIndo(item.tanggal)}</td>
        <td class="py-3 px-3 whitespace-nowrap">${escapeHTML(item.jam_ke)}</td>
        <td class="py-3 px-3 font-semibold text-indigo-700 whitespace-nowrap">${escapeHTML(item.kelas)}</td>
        <td class="py-3 px-3">${escapeHTML(item.mata_pelajaran)}</td>
        <td class="py-3 px-3">${escapeHTML(item.materi)}</td>
        <td class="py-3 px-3 text-xs">${escapeHTML(item.kehadiran)}</td>
        <td class="py-3 px-3 text-xs text-slate-600">${escapeHTML(item.refleksi || "-")}</td>
        <td class="py-3 px-3 text-center whitespace-nowrap no-print">
          <button onclick="editJurnal('${item.id}')" title="Edit" class="p-1.5 text-amber-600 hover:bg-amber-50 rounded-md transition">
            <i data-lucide="pencil" class="w-4 h-4"></i>
          </button>
          <button onclick="deleteJurnal('${item.id}')" title="Hapus" class="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </td>
      </tr>
    `
    )
    .join("");

  lucide.createIcons();
}

// Tambah atau Update Jurnal
document.getElementById("jurnal-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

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

  const btn = document.getElementById("btn-save-jurnal");
  btn.disabled = true;

  try {
    if (id) {
      // Update data milik sendiri
      const { error } = await supabaseClient
        .from("jurnal_mengajar")
        .update(payload)
        .eq("id", id);
      if (error) throw error;
      showToast("Jurnal berhasil diperbarui.");
    } else {
      // Insert data baru
      const { error } = await supabaseClient
        .from("jurnal_mengajar")
        .insert([payload]);
      if (error) throw error;
      showToast("Jurnal berhasil disimpan.");
    }

    resetJurnalForm();
    await fetchJurnal();
  } catch (err) {
    showToast("Gagal menyimpan: " + err.message, "error");
  } finally {
    btn.disabled = false;
  }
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

  document.getElementById("form-jurnal-title").innerHTML = `
    <i data-lucide="edit-3" class="w-5 h-5 text-amber-600"></i>
    <span>Edit Jurnal Mengajar</span>
  `;
  document.getElementById("btn-cancel-edit").classList.remove("hidden");
  document.getElementById("btn-save-jurnal").querySelector("span").textContent = "Update Jurnal";
  lucide.createIcons();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetJurnalForm() {
  document.getElementById("jurnal-form").reset();
  document.getElementById("jurnal-id").value = "";
  setDefaultDate();
  document.getElementById("form-jurnal-title").innerHTML = `
    <i data-lucide="pen-square" class="w-5 h-5 text-indigo-600"></i>
    <span>Catat Jurnal Mengajar Baru</span>
  `;
  document.getElementById("btn-cancel-edit").classList.add("hidden");
  document.getElementById("btn-save-jurnal").querySelector("span").textContent = "Simpan Jurnal";
  lucide.createIcons();
}

async function deleteJurnal(id) {
  if (!confirm("Yakin ingin menghapus catatan jurnal ini?")) return;

  const { error } = await supabaseClient.from("jurnal_mengajar").delete().eq("id", id);
  if (error) {
    showToast("Gagal menghapus: " + error.message, "error");
    return;
  }
  showToast("Jurnal dihapus.");
  fetchJurnal();
}

// Export ke CSV / Excel (Dengan BOM UTF-8 agar langsung rapi saat dibuka di Microsoft Excel)
function exportToCSV() {
  const data = getFilteredJurnal();
  if (data.length === 0) {
    showToast("Tidak ada data untuk diexport.", "error");
    return;
  }

  const headers = ["No", "Tanggal", "Jam Ke", "Kelas", "Mata Pelajaran", "Materi", "Kehadiran Siswa", "Refleksi"];
  const rows = data.map((item, idx) => [
    idx + 1,
    item.tanggal,
    `"${(item.jam_ke || "").replace(/"/g, '""')}"`,
    `"${(item.kelas || "").replace(/"/g, '""')}"`,
    `"${(item.mata_pelajaran || "").replace(/"/g, '""')}"`,
    `"${(item.materi || "").replace(/"/g, '""')}"`,
    `"${(item.kehadiran || "").replace(/"/g, '""')}"`,
    `"${(item.refleksi || "").replace(/"/g, '""')}"`,
  ]);

  const csvContent = "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const bulan = document.getElementById("filter-bulan").value || "Semua";
  const link = document.createElement("a");
  link.href = url;
  link.download = `Jurnal_Mengajar_${bulan}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

// Cetak Laporan PDF ke Kepala Sekolah
function printLaporanPDF() {
  const filterBulan = document.getElementById("filter-bulan").value;
  const periodeEl = document.getElementById("print-periode");

  if (filterBulan) {
    const [tahun, bulan] = filterBulan.split("-");
    const namaBulan = new Date(tahun, bulan - 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" });
    periodeEl.textContent = namaBulan;
  } else {
    periodeEl.textContent = "Semua Periode";
  }

  window.print();
}

// =========================================================================
// 3. GENERATOR ADMINISTRASI AI (CLOUDFLARE PAGES FUNCTION)
// =========================================================================
document.getElementById("ai-form").addEventListener("submit", async (e) => {
  e.preventDefault();

  const jenis = document.getElementById("ai-jenis").value;
  const mapel = document.getElementById("ai-mapel").value.trim();
  const kelas = document.getElementById("ai-kelas").value.trim();
  const topik = document.getElementById("ai-topik").value.trim();
  const detail = document.getElementById("ai-detail").value.trim();

  const btn = document.getElementById("btn-generate-ai");
  const outputContainer = document.getElementById("ai-output-container");
  const btnCopy = document.getElementById("btn-copy-ai");
  const btnWord = document.getElementById("btn-word-ai");

  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Sedang Menyusun Dokumen...</span>`;
  lucide.createIcons();

  outputContainer.innerHTML = `
    <div class="h-full flex flex-col items-center justify-center text-center py-16">
      <div class="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-3"></div>
      <p class="text-sm font-semibold text-slate-700">AI sedang merancang ${escapeHTML(jenis)}...</p>
      <p class="text-xs text-slate-400 mt-1">Mohon tunggu sekitar 5 - 10 detik.</p>
    </div>
  `;

  try {
    const response = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jenis, mapel, kelas, topik, detail }),
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Gagal memproses permintaan AI.");

    outputContainer.innerHTML = data.result;
    btnCopy.disabled = false;
    btnWord.disabled = false;
    showToast("Dokumen berhasil dibuat!");
  } catch (err) {
    outputContainer.innerHTML = `
      <div class="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
        <strong>Terjadi Kesalahan:</strong> ${escapeHTML(err.message)}
      </div>
    `;
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Buat Dokumen Sekarang</span>`;
    lucide.createIcons();
  }
});

// Salin Hasil AI ke Clipboard
async function copyAIResult() {
  const outputText = document.getElementById("ai-output-container").innerText;
  try {
    await navigator.clipboard.writeText(outputText);
    showToast("Teks dokumen berhasil disalin!");
  } catch (err) {
    showToast("Gagal menyalin teks.", "error");
  }
}

// Download Hasil AI sebagai File Microsoft Word (.doc)
function downloadWordDoc() {
  const content = document.getElementById("ai-output-container").innerHTML;
  const jenis = document.getElementById("ai-jenis").value;
  const mapel = document.getElementById("ai-mapel").value.trim() || "Dokumen";

  const htmlHeader = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' 
          xmlns:w='urn:schemas-microsoft-com:office:word' 
          xmlns='http://www.w3.org/TR/REC-html40'>
    <head>
      <meta charset='utf-8'>
      <title>${jenis} - ${mapel}</title>
      <style>
        body { font-family: 'Times New Roman', serif; font-size: 12pt; line-height: 1.5; }
        table { width: 100%; border-collapse: collapse; margin: 10px 0; }
        th, td { border: 1px solid #000000; padding: 6px 8px; text-align: left; }
        th { background-color: #f2f2f2; font-weight: bold; }
        h3 { font-size: 14pt; margin-top: 12px; margin-bottom: 4px; }
      </style>
    </head>
    <body>
  `;
  const htmlFooter = "</body></html>";
  const fullHTML = htmlHeader + content + htmlFooter;

  const blob = new Blob(["\ufeff", fullHTML], { type: "application/msword" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${jenis.replace(/\s+/g, "_")}_${mapel.replace(/\s+/g, "_")}.doc`;
  link.click();
  URL.revokeObjectURL(url);
}

// =========================================================================
// HELPER UTILITIES
// =========================================================================
function formatTanggalIndo(dateString) {
  if (!dateString) return "-";
  const date = new Date(dateString + "T00:00:00");
  return date.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

function escapeHTML(str) {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
