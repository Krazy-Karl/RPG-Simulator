import type { CapacitorConfig } from "@capacitor/cli";

/** Appli Android : le jeu web (dist/) emballé dans une vraie appli (plein écran, paysage, hors ligne). */
const config: CapacitorConfig = {
  appId: "com.krazykarl.rpgsimulator",
  appName: "RPG Simulator",
  webDir: "dist",
  android: { backgroundColor: "#1f140c" },
};

export default config;
