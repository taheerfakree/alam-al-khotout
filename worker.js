const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });

const clean = (value) => String(value || "").replace(/\D/g, "");

const valid = (body) =>
  typeof body?.number === "string" &&
  /^0?7\d{9,10}$/.test(body.number) &&
  Number.isSafeInteger(Number(body.price)) &&
  Number(body.price) > 0;

async function signature(payload, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return btoa(String.fromCharCode(...new Uint8Array(signed)))
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function makeCookie(env) {
  const payload = btoa(
    JSON.stringify({ admin: true, exp: Date.now() + 28800000 }),
  )
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return payload + "." + (await signature(payload, env.SESSION_SECRET));
}

async function isAdmin(request, env) {
  try {
    if (!env.SESSION_SECRET) return false;

    const cookieHeader = request.headers.get("Cookie") || "";
    const match = cookieHeader.match(/(?:^|;\s*)alam_admin=([^;]+)/);
    if (!match) return false;

    const [payload, suppliedSignature] = match[1].split(".");
    if (!payload || !suppliedSignature) return false;
    if (suppliedSignature !== await signature(payload, env.SESSION_SECRET)) {
      return false;
    }

    const encoded = payload.replace(/-/g, "+").replace(/_/g, "/");
    const data = JSON.parse(atob(encoded));
    return data.admin === true && data.exp > Date.now();
  } catch {
    return false;
  }
}

const cookie = (value, age) =>
  "alam_admin=" + value +
  "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=" + age;

async function db(env, path, method = "GET", body) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("إعدادات قاعدة البيانات غير مكتملة");
  }

  const base = env.SUPABASE_URL.replace(/\/$/, "");
  const response = await fetch(base + "/rest/v1/" + path, {
    method,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    throw new Error("خطأ في قاعدة البيانات (" + response.status + ")");
  }
  return data;
}

const shape = (row) => ({
  id: row.id,
  number: row.phone_number,
  price: Number(row.price),
  active: row.status === "available",
});

async function api(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  try {
    if (path === "/api/config" && method === "GET") {
      return json({
        whatsapp: clean(env.WHATSAPP_NUMBER || "9647711667730"),
      });
    }

    if (path === "/api/login" && method === "POST") {
      const body = await request.json();
      if (
        !env.ADMIN_PASSWORD ||
        String(env.ADMIN_PASSWORD).length < 12 ||
        !env.SESSION_SECRET ||
        String(env.SESSION_SECRET).length < 32 ||
        body.username !== (env.ADMIN_USERNAME || "Taheer") ||
        body.password !== env.ADMIN_PASSWORD
      ) {
        return json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة" }, 401);
      }

      return json(
        { ok: true },
        200,
        { "Set-Cookie": cookie(await makeCookie(env), 28800) },
      );
    }

    if (path === "/api/logout" && method === "POST") {
      if (!(await isAdmin(request, env))) {
        return json({ error: "يلزم تسجيل الدخول" }, 401);
      }
      return json({ ok: true }, 200, { "Set-Cookie": cookie("", 0) });
    }

    if (path === "/api/products" && method === "GET") {
      const rows = await db(
        env,
        "phone_numbers?select=id,phone_number,price,status&status=eq.available&order=created_at.desc",
      );
      return json((rows || []).map(shape));
    }

    if (path.startsWith("/api/admin/")) {
      if (!(await isAdmin(request, env))) {
        return json({ error: "يلزم تسجيل الدخول" }, 401);
      }

      if (path === "/api/admin/products" && method === "GET") {
        const rows = await db(
          env,
          "phone_numbers?select=id,phone_number,price,status,created_at&order=created_at.desc",
        );
        return json((rows || []).map(shape));
      }

      if (path === "/api/admin/products" && method === "POST") {
        const body = await request.json();
        if (!valid(body)) {
          return json({ error: "تحقق من رقم الهاتف والسعر" }, 400);
        }

        const rows = await db(env, "phone_numbers", "POST", {
          phone_number: body.number,
          price: Number(body.price),
          status: "available",
        });
        return json({ id: rows?.[0]?.id });
      }

      const match = path.match(/^\/api\/admin\/products\/([^/]+)$/);
      if (match) {
        const id = encodeURIComponent(match[1]);

        if (method === "PUT") {
          const body = await request.json();
          if (!valid(body)) {
            return json({ error: "تحقق من رقم الهاتف والسعر" }, 400);
          }

          const rows = await db(env, "phone_numbers?id=eq." + id, "PATCH", {
            phone_number: body.number,
            price: Number(body.price),
            status: body.active === false ? "sold" : "available",
          });
          if (!rows?.length) {
            return json({ error: "الرقم غير موجود" }, 404);
          }
          return json({ ok: true });
        }

        if (method === "DELETE") {
          const rows = await db(
            env,
            "phone_numbers?id=eq." + id,
            "DELETE",
          );
          if (!rows?.length) {
            return json({ error: "الرقم غير موجود" }, 404);
          }
          return json({ ok: true });
        }
      }
    }

    return json({ error: "المسار غير موجود" }, 404);
  } catch (error) {
    return json({ error: error.message || "حدث خطأ في الخادم" }, 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return api(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
