const config = {
  url: window.SAM_SUPABASE_URL,
  key: window.SAM_SUPABASE_ANON_KEY
};
const pageMode = document.body.dataset.portal;
const authPanel = document.getElementById("auth-panel");
const authStatus = document.getElementById("auth-status");
const configNote = document.getElementById("config-note");
const memberApp = document.getElementById("member-app");
const adminApp = document.getElementById("admin-app");
const boardStatus = document.getElementById("board-status");
const postList = document.getElementById("post-list");
const isConfigured = config.url && config.key &&
  !config.url.includes("YOUR_PROJECT_ID") &&
  !config.key.includes("YOUR_SUPABASE_PUBLISHABLE_KEY");

const setStatus = (element, message, isError = false) => {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("error", isError);
};
const showConfigHelp = (message) => {
  configNote.textContent = message;
  configNote.classList.remove("hidden");
};

if (!isConfigured) {
  showConfigHelp("Email sign-in is not connected yet. The site owner must finish the Supabase setup described in SETUP.md.");
  document.querySelectorAll("form button[type=submit]").forEach((button) => { button.disabled = true; });
} else {
  startPortal().catch((error) => {
    showConfigHelp(`Could not load the sign-in service: ${error.message}`);
    document.querySelectorAll("form button[type=submit]").forEach((button) => { button.disabled = true; });
  });
}

async function startPortal() {
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  const supabase = createClient(config.url, config.key, {
    auth: { autoRefreshToken: true, detectSessionInUrl: true, persistSession: true }
  });
  let activeUserId = null;
  let activeIsAdmin = false;
  let refreshTimer = null;

  const showSignedOut = () => {
    activeUserId = null;
    if (refreshTimer) window.clearInterval(refreshTimer);
    authPanel?.classList.remove("hidden");
    memberApp?.classList.add("hidden");
    adminApp?.classList.add("hidden");
  };

  const loadProfile = async (user) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    return data?.display_name || "SAM member";
  };

  const handleUser = async (user) => {
    if (!user || activeUserId === user.id) return;
    activeUserId = user.id;
    setStatus(authStatus, "Checking account access…");
    const { data: isAdmin, error } = await supabase.rpc("is_sam_admin");
    if (error) {
      activeUserId = null;
      setStatus(authStatus, `Could not verify account access: ${error.message}`, true);
      return;
    }
    activeIsAdmin = Boolean(isAdmin);
    if (pageMode === "members" && activeIsAdmin) {
      window.location.replace("admin.html");
      return;
    }
    if (pageMode === "admin" && !activeIsAdmin) {
      window.location.replace("members.html?access=denied");
      return;
    }

    authPanel.classList.add("hidden");
    const app = pageMode === "admin" ? adminApp : memberApp;
    app.classList.remove("hidden");
    const name = await loadProfile(user).catch((profileError) => {
      setStatus(boardStatus, `Could not load your profile: ${profileError.message}`, true);
      return "SAM member";
    });
    const nameTarget = document.getElementById("member-name");
    if (nameTarget) nameTarget.textContent = name;
    await loadBoard();
    if (!refreshTimer) refreshTimer = window.setInterval(loadBoard, 45000);
  };

  async function loadBoard() {
    if (!activeUserId) return;
    setStatus(boardStatus, "Loading community posts…");
    const { data, error } = await supabase
      .from("posts")
      .select("id, kind, title, body, author_id, created_at, author:profiles!posts_author_id_fkey(display_name), replies(id, body, author_id, created_at, author:profiles!replies_author_id_fkey(display_name))")
      .order("created_at", { ascending: false });
    if (error) {
      setStatus(boardStatus, `Could not load the community board: ${error.message}`, true);
      return;
    }
    setStatus(boardStatus, "");
    renderPosts(data || []);
  }

  const addReply = async (postId, body, statusElement) => {
    const { error } = await supabase.from("replies").insert({ post_id: postId, body });
    if (error) {
      setStatus(statusElement, `Could not publish your reply: ${error.message}`, true);
      return false;
    }
    setStatus(statusElement, "Reply posted.");
    await loadBoard();
    return true;
  };

  const removePost = async (postId) => {
    const { error } = await supabase.from("posts").delete().eq("id", postId);
    if (error) {
      setStatus(boardStatus, `Could not delete the post: ${error.message}`, true);
      return;
    }
    await loadBoard();
  };

  const removeReply = async (replyId) => {
    const { error } = await supabase.from("replies").delete().eq("id", replyId);
    if (error) {
      setStatus(boardStatus, `Could not delete the reply: ${error.message}`, true);
      return;
    }
    await loadBoard();
  };

  function renderPosts(posts) {
    postList.replaceChildren();
    if (posts.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "No posts yet. Start the conversation with a note or question.";
      postList.append(empty);
      return;
    }
    for (const post of posts) {
      const article = document.createElement("article");
      article.className = "post";
      const topline = document.createElement("div");
      topline.className = "post-topline";
      const kind = document.createElement("span");
      kind.className = `post-kind${post.kind === "question" ? " question" : ""}`;
      kind.textContent = post.kind;
      const date = document.createElement("time");
      date.className = "post-date";
      date.dateTime = post.created_at;
      date.textContent = formatDate(post.created_at);
      topline.append(kind, date);
      const title = document.createElement("h3");
      title.textContent = post.title;
      const body = document.createElement("p");
      body.className = "post-body";
      body.textContent = post.body;
      const author = document.createElement("p");
      author.className = "post-author";
      author.textContent = `Posted by ${post.author?.display_name || "SAM member"}`;
      article.append(topline, title, body, author);

      const replies = document.createElement("div");
      replies.className = "reply-list";
      for (const reply of [...(post.replies || [])].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))) {
        const replyArticle = document.createElement("article");
        replyArticle.className = "reply";
        const replyMeta = document.createElement("p");
        replyMeta.className = "reply-meta";
        replyMeta.textContent = `${reply.author?.display_name || "SAM member"} · ${formatDate(reply.created_at)}`;
        const replyBody = document.createElement("p");
        replyBody.className = "reply-body";
        replyBody.textContent = reply.body;
        replyArticle.append(replyMeta, replyBody);
        if (activeIsAdmin || reply.author_id === activeUserId) {
          const deleteReply = document.createElement("button");
          deleteReply.type = "button";
          deleteReply.className = "button button-danger";
          deleteReply.textContent = "Delete reply";
          deleteReply.addEventListener("click", () => removeReply(reply.id));
          replyArticle.append(deleteReply);
        }
        replies.append(replyArticle);
      }
      article.append(replies);

      const replyForm = document.createElement("form");
      replyForm.className = "reply-form";
      const replyInput = document.createElement("textarea");
      replyInput.name = "body";
      replyInput.required = true;
      replyInput.maxLength = 2000;
      replyInput.setAttribute("aria-label", `Reply to ${post.title}`);
      replyInput.placeholder = "Write a reply…";
      const replyActions = document.createElement("div");
      replyActions.className = "form-actions";
      const replyButton = document.createElement("button");
      replyButton.type = "submit";
      replyButton.className = "button button-secondary";
      replyButton.textContent = "Reply";
      replyActions.append(replyButton);
      const replyStatus = document.createElement("p");
      replyStatus.className = "status";
      replyStatus.setAttribute("role", "status");
      replyForm.append(replyInput, replyActions, replyStatus);
      replyForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const value = replyInput.value.trim();
        if (!value) {
          setStatus(replyStatus, "Write a reply before posting.", true);
          return;
        }
        replyButton.disabled = true;
        const saved = await addReply(post.id, value, replyStatus);
        if (!saved) replyButton.disabled = false;
      });
      article.append(replyForm);

      if (activeIsAdmin || post.author_id === activeUserId) {
        const actions = document.createElement("div");
        actions.className = "post-actions";
        const deletePost = document.createElement("button");
        deletePost.type = "button";
        deletePost.className = "button button-danger";
        deletePost.textContent = "Delete post";
        deletePost.addEventListener("click", () => removePost(post.id));
        actions.append(deletePost);
        article.append(actions);
      }
      postList.append(article);
    }
  }

  const formatDate = (value) => new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));

  document.getElementById("sign-in-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button[type=submit]");
    const email = document.getElementById("auth-email").value.trim();
    button.disabled = true;
    setStatus(authStatus, "Sending a sign-in link…");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: new URL(window.location.pathname, window.location.origin).href
      }
    });
    button.disabled = false;
    setStatus(authStatus, error
      ? `Sign-in link could not be sent: ${error.message}`
      : "If this email has been invited, a sign-in link is on its way. Check your inbox and spam folder.", Boolean(error));
  });

  document.getElementById("post-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]");
    const title = document.getElementById("post-title").value.trim();
    const body = document.getElementById("post-body").value.trim();
    if (!title || !body) {
      setStatus(document.getElementById("post-status"), "Enter a title and post text.", true);
      return;
    }
    button.disabled = true;
    setStatus(document.getElementById("post-status"), "Publishing…");
    const { error } = await supabase.from("posts").insert({
      kind: document.getElementById("post-kind").value,
      title,
      body
    });
    button.disabled = false;
    if (error) {
      setStatus(document.getElementById("post-status"), `Could not publish your post: ${error.message}`, true);
      return;
    }
    form.reset();
    setStatus(document.getElementById("post-status"), "Your post is now shared with SAM members.");
    await loadBoard();
  });

  document.getElementById("invite-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]");
    const email = document.getElementById("invite-email").value.trim();
    const displayName = document.getElementById("invite-name").value.trim();
    button.disabled = true;
    setStatus(document.getElementById("invite-status"), "Sending invitation…");
    const { error } = await supabase.functions.invoke("invite-member", {
      body: { email, displayName }
    });
    button.disabled = false;
    if (error) {
      setStatus(document.getElementById("invite-status"), `Invitation could not be sent: ${error.message}`, true);
      return;
    }
    form.reset();
    setStatus(document.getElementById("invite-status"), "Invitation sent. The member can use the emailed link to join SAM.");
  });

  document.getElementById("refresh-board")?.addEventListener("click", loadBoard);
  document.querySelectorAll("[data-sign-out]").forEach((button) => {
    button.addEventListener("click", async () => {
      const { error } = await supabase.auth.signOut();
      if (error) setStatus(boardStatus, `Could not sign out: ${error.message}`, true);
    });
  });

  const denied = new URLSearchParams(window.location.search).has("access");
  if (denied) setStatus(authStatus, "That account is a member account. Admin access is granted separately.", true);
  supabase.auth.onAuthStateChange((event, session) => {
    if (!["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) return;
    window.setTimeout(() => {
      if (session?.user) void handleUser(session.user);
      else showSignedOut();
    }, 0);
  });
}
