let transientFragmentToken =
  typeof window === "undefined"
    ? null
    : new URLSearchParams(window.location.hash.slice(1)).get("token");

if (transientFragmentToken && window.location.hash) {
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + window.location.search,
  );
}

export function consumeFragmentToken(location: Location = window.location) {
  const token = new URLSearchParams(location.hash.slice(1)).get("token");
  if (token) {
    // React development StrictMode invokes state initializers twice. Retain
    // the credential in module memory only for that synchronous mount.
    transientFragmentToken = token;
  }
  const resolvedToken = token ?? transientFragmentToken;
  if (location.hash) {
    window.history.replaceState(
      window.history.state,
      "",
      location.pathname + location.search,
    );
  }
  return resolvedToken;
}

export function clearFragmentTokenMemory() {
  transientFragmentToken = null;
}
