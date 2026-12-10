// Better Auth's sign-in and sign-out are POSTs. A plain link sends a GET, which the server answers
// with an empty 404, so every sign-in and sign-out control goes through these.
export async function signIn(callbackURL = window.location.pathname) {
  const res = await fetch("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "github", callbackURL }),
  });
  const { url } = (await res.json()) as { url?: string };
  if (url) window.location.assign(url);
}

export async function signOut() {
  await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  window.location.reload();
}
