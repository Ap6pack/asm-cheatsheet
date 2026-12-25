import { existsSync } from "node:fs";
import type { NextConfig } from "next";
import image from "./src/lib/game/linux/image.json";

const nextConfig: NextConfig = {
  output: "export",
  env: {
    // Shadow Hunt only offers Real Linux when scripts/fetch-linux-image.mjs got the image.
    REAL_LINUX: existsSync(`public/linux/${image.version}/state.bin.zst`) ? "1" : "",
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
