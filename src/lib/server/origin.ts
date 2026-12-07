export function getRequestOrigin(request: Request): string {
  const fwdHost = request.headers.get("x-forwarded-host");
  const fwdProto = request.headers.get("x-forwarded-proto") || "https";
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  const host = request.headers.get("host");
  if (host) {
    const proto =
      host.startsWith("localhost") ||
      host.startsWith("127.0.0.1") ||
      /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(host)
        ? "http"
        : "https";
    return `${proto}://${host}`;
  }
  return new URL(request.url).origin;
}

export function isHttpsRequest(request: Request): boolean {
  const fwdProto = request.headers.get("x-forwarded-proto");
  if (fwdProto) {
    return fwdProto.split(",")[0].trim().toLowerCase() === "https";
  }
  return getRequestOrigin(request).startsWith("https://");
}
