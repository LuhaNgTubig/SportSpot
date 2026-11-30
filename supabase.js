
// SPORTSPOT SUPABASE CONNECTION

const { createClient } = window.supabase;

const SUPABASE_URL = "YOUR_PROJECT_URL";
const SUPABASE_PUBLISHABLE_KEY = "YOUR_PUBLISHABLE_KEY";

const supabaseClient = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

// Check whether a user is currently signed in.
async function checkUserSession() {
  const { data, error } = await supabaseClient.auth.getSession();

  if (error) {
    console.error("Session error:", error.message);
    return;
  }

  console.log("Current session:", data.session);
}

checkUserSession();
