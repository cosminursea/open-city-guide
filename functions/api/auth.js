// GitHub sign-in for the browser editor (Decap CMS), step 1 of 2.
// Decap opens a popup here; we send the editor on to GitHub. GitHub then sends them back to
// /api/callback (functions/api/callback.js). Setup steps are in docs/deploy.md.

const SCOPES = new Set(["repo", "public_repo"]);

export function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  if (!env.GITHUB_CLIENT_ID) return new Response("GITHUB_CLIENT_ID is not set in the Pages project", { status: 500 });
  if ((url.searchParams.get("provider") ?? "github") !== "github") {
    return new Response("Only the GitHub provider is supported", { status: 400 });
  }

  const requested = url.searchParams.get("scope") ?? "repo";
  const scope = SCOPES.has(requested) ? requested : "repo";
  const state = crypto.randomUUID();

  const github = new URL("https://github.com/login/oauth/authorize");
  github.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  github.searchParams.set("redirect_uri", `${url.origin}/api/callback`);
  github.searchParams.set("scope", scope);
  github.searchParams.set("allow_signup", "false");
  github.searchParams.set("state", state);

  return new Response(null, {
    status: 302,
    headers: {
      Location: github.toString(),
      "Set-Cookie": `decap_oauth_state=${state}; Path=/api/callback; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
      "Cache-Control": "no-store",
    },
  });
}
