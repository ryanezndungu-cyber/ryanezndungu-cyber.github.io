# SAM member and admin portals

The GitHub Pages site is static. Supabase provides email authentication and the shared database; the service-role key is used only by the Supabase Edge Function and must never be added to this repository.

## Configure the Supabase project

1. Create a Supabase project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. In **Project Settings → API**, copy the Project URL and the public publishable/anon key into `assets/supabase-config.js`. These are intended for browser use; do not use a secret or service-role key.
3. In **Authentication → URL Configuration**, set the site URL to `https://ryanezndungu-cyber.github.io` and allow that URL plus `https://ryanezndungu-cyber.github.io/**` as redirects. Enable email authentication. In the Auth settings, disable public sign-ups so only accounts invited by an admin (and your initial admin account) can join.
4. Open **SQL Editor**, run `supabase/schema.sql`.
5. In **Authentication → Users**, invite your own email address. Open the emailed link once to create/confirm the admin account.
6. In SQL Editor, grant your account admin access (replace the example address):

   ```sql
   insert into public.sam_admins (user_id)
   select id from auth.users where lower(email) = lower('you@example.com')
   on conflict (user_id) do nothing;
   ```

7. Install the [Supabase CLI](https://supabase.com/docs/guides/cli) and link this project. Set the site origin for the invite function, then deploy it:

   ```sh
   supabase secrets set SITE_URL=https://ryanezndungu-cyber.github.io
   supabase functions deploy invite-member
   ```

   Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not copy the service-role key into GitHub or browser code.
8. Commit and push the configured `assets/supabase-config.js` to `main`. GitHub Pages will publish the member and admin portals.

## Portal links

- Members: `https://ryanezndungu-cyber.github.io/members.html`
- Admin: `https://ryanezndungu-cyber.github.io/admin.html`

Both links require sign-in. The admin path is not a security control: the database checks admin membership, and only accounts listed in `public.sam_admins` receive admin privileges. Admins can invite additional members from the admin portal. Invited members receive a one-time email link and can share posts and replies with signed-in members.
