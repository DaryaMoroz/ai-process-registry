// Next can normalize the request URL hostname to localhost even when the browser sent 127.0.0.1.
export function loopbackOrigin(request: Request) {
  const host = request.headers.get("host");
  return host && /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(host) ? "http://" + host : null;
}
