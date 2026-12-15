import type { MetadataRoute } from "next";
import { DESCRIPTION, NAME } from "./site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: NAME,
    short_name: "Pomodoro",
    description: DESCRIPTION,
    start_url: "/",
    display: "fullscreen",
    background_color: "#0b0b0c",
    theme_color: "#0b0b0c",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
