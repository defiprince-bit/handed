import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // libSQL ships a native module for local file databases; keep it out of the bundle.
  serverExternalPackages: ["@libsql/client", "libsql"],
  // The bundled avatar generator is loaded at run time by /api/avatar; ship it with that function.
  outputFileTracingIncludes: { "/api/avatar": ["./src/lib/avatar-gen/**"] },
};

export default nextConfig;
