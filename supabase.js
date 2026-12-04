
const SUPABASE_URL = "https://camnkcibnqxbrzwwbbdg.supabase.co";

const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_gzCfwpaF4AEeBxhz3WI1Lg_Y4p-FOHE";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true
    }
  }
);

window.supabaseClient = supabaseClient;
