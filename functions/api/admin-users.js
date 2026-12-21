function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function verifyAdmin(request, env) {
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return { ok: false, status: 401, error: "Token login tidak ditemukan." };

  const supabaseUrl = env.SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return { ok: false, status: 500, error: "SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diatur di Cloudflare." };
  }

  // Verifikasi JWT user pemanggil
  const userResp = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: serviceKey },
  });
  if (!userResp.ok) return { ok: false, status: 401, error: "Sesi tidak valid." };
  const caller = await userResp.json();

  // Cek apakah pemanggil adalah admin yang approved
  const accessResp = await fetch(
    `${supabaseUrl}/rest/v1/user_access?user_id=eq.${encodeURIComponent(caller.id)}&select=role,status`,
    {
      headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
    }
  );
  const accessRows = await accessResp.json();
  const callerAccess = Array.isArray(accessRows) ? accessRows[0] : null;
  if (!callerAccess || callerAccess.role !== "admin" || callerAccess.status !== "approved") {
    return { ok: false, status: 403, error: "Akses ditolak. Hanya Admin yang diizinkan." };
  }

  return { ok: true, caller, supabaseUrl, serviceKey };
}

export async function onRequestGet(context) {
  const auth = await verifyAdmin(context.request, context.env);
  if (!auth.ok) return jsonRes({ error: auth.error }, auth.status);

  const { supabaseUrl, serviceKey } = auth;
  const headers = { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey };

  const accessResp = await fetch(`${supabaseUrl}/rest/v1/user_access?select=*&order=created_at.desc`, { headers });
  const accessList = accessResp.ok ? await accessResp.json() : [];

  const authUsersResp = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=1&per_page=200`, { headers });
  const authUsersJson = authUsersResp.ok ? await authUsersResp.json() : { users: [] };
  const authMap = new Map((authUsersJson.users || []).map((u) => [u.id, u]));

  const users = (accessList || []).map((row) => {
    const au = authMap.get(row.user_id) || {};
    return {
      ...row,
      email_confirmed_at: au.email_confirmed_at || null,
      auth_last_sign_in_at: au.last_sign_in_at || null,
      banned_until: au.banned_until || null,
    };
  });

  return jsonRes({ users });
}

export async function onRequestPost(context) {
  const auth = await verifyAdmin(context.request, context.env);
  if (!auth.ok) return jsonRes({ error: auth.error }, auth.status);

  const { caller, supabaseUrl, serviceKey } = auth;
  const body = await context.request.json();
  const { action, userId, status, role, note } = body || {};

  if (!userId) return jsonRes({ error: "userId wajib diisi." }, 400);

  const headers = {
    Authorization: `Bearer ${serviceKey}`,
    apikey: serviceKey,
    "Content-Type": "application/json",
  };

  if (action === "update") {
    const patch = {
      updated_at: new Date().toISOString(),
      note: note ?? null,
    };
    if (status && ["pending", "approved", "rejected", "suspended"].includes(status)) {
      patch.status = status;
      if (status === "approved") {
        patch.approved_by = caller.id;
        patch.approved_at = new Date().toISOString();
      }
    }
    if (role && ["admin", "user"].includes(role)) {
      patch.role = role;
    }

    const upd = await fetch(`${supabaseUrl}/rest/v1/user_access?user_id=eq.${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify(patch),
    });
    if (!upd.ok) return jsonRes({ error: await upd.text() }, 400);

    // Sinkronkan ban di Supabase Auth saat suspended/rejected
    const shouldBan = patch.status === "suspended" || patch.status === "rejected";
    await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ ban_duration: shouldBan ? "876000h" : "none" }),
    });

    return jsonRes({ ok: true, updated: await upd.json() });
  }

  if (action === "delete") {
    if (userId === caller.id) {
      return jsonRes({ error: "Admin tidak bisa menghapus akunnya sendiri." }, 400);
    }

    const delAuth = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: "DELETE",
      headers,
    });
    if (!delAuth.ok) return jsonRes({ error: await delAuth.text() }, 400);

    await fetch(`${supabaseUrl}/rest/v1/user_access?user_id=eq.${encodeURIComponent(userId)}`, {
      method: "DELETE",
      headers,
    });

    return jsonRes({ ok: true, deletedUserId: userId });
  }

  return jsonRes({ error: "Action tidak dikenal." }, 400);
}
