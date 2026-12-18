async function routeSignedInUser() {
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  const supabase = createClient(window.SAM_SUPABASE_URL, window.SAM_SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: true, detectSessionInUrl: true, persistSession: true }
  });
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session) return;
  const { data: isAdmin, error } = await supabase.rpc("is_sam_admin");
  if (error) throw error;
  window.location.replace(isAdmin ? "admin.html" : "members.html");
}

routeSignedInUser().catch((error) => {
  const status = document.getElementById("landing-auth-status");
  if (!status) return;
  status.textContent = `You are signed in, but SAM could not verify your account: ${error.message}. Choose a portal or try again.`;
  status.classList.remove("hidden");
});
