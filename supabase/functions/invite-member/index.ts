const jsonHeaders = { "Content-Type": "application/json" };

Deno.serve(async (request: Request) => {
  const siteUrl = Deno.env.get("SITE_URL")?.replace(/\/+$/, "");
  const origin = request.headers.get("origin");
  const corsHeaders = {
    "Access-Control-Allow-Origin": siteUrl || "",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
  const respond = (status: number, body: Record<string, string>) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, ...jsonHeaders } });

  if (!siteUrl) return respond(500, { error: "Invitation service is not configured." });
  if (origin && origin !== siteUrl) return respond(403, { error: "Request origin is not allowed." });
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond(405, { error: "Method not allowed." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("authorization");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return respond(500, { error: "Invitation service is not configured." });
  }
  if (!authorization?.startsWith("Bearer ")) {
    return respond(401, { error: "Sign in with an administrator account first." });
  }

  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return respond(400, { error: "Provide a valid invitation request." });
  }
  if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
    return respond(400, { error: "Provide a valid invitation request." });
  }
  const requestBody = parsedBody as { email?: unknown; displayName?: unknown };
  const email = typeof requestBody.email === "string" ? requestBody.email.trim().toLowerCase() : "";
  const displayName = typeof requestBody.displayName === "string" ? requestBody.displayName.trim() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return respond(400, { error: "Enter a valid email address." });
  }
  if (displayName.length < 1 || displayName.length > 80) {
    return respond(400, { error: "Display name must be between 1 and 80 characters." });
  }

  const rpcResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/is_sam_admin`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      authorization,
      "content-type": "application/json"
    },
    body: "{}"
  });
  if (!rpcResponse.ok) return respond(401, { error: "Could not verify administrator access." });
  if (await rpcResponse.json() !== true) {
    return respond(403, { error: "Only SAM administrators can invite members." });
  }

  const inviteUrl = new URL(`${supabaseUrl}/auth/v1/invite`);
  inviteUrl.searchParams.set("redirect_to", `${siteUrl}/members.html`);
  const inviteResponse = await fetch(inviteUrl, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      authorization: `Bearer ${serviceRoleKey}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({ email, data: { display_name: displayName } })
  });
  if (!inviteResponse.ok) {
    return respond(400, { error: "Supabase could not send the invitation. Check the email and project email settings." });
  }
  return respond(200, { message: "Invitation sent." });
});
