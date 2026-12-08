import type { LauncherIcon } from "./launcherIcon";
import multicolor from "@/assets/launcher-icons/multicolor_original.webp";
import glass from "@/assets/launcher-icons/multicolor_glass.webp";
import christmas from "@/assets/launcher-icons/christmas.webp";
import newYear from "@/assets/launcher-icons/new_year.webp";
import summer from "@/assets/launcher-icons/summer.webp";
import carnival from "@/assets/launcher-icons/carnival.webp";
import fathersDay from "@/assets/launcher-icons/fathers_day.webp";
import mothersDay from "@/assets/launcher-icons/mothers_day.webp";
import easter from "@/assets/launcher-icons/easter.webp";
import saoJoao from "@/assets/launcher-icons/sao_joao.webp";

/** Display copies of the existing Android Master preview art. Not used by the install manifest. */
export const launcherIconAssets: Record<LauncherIcon, string> = {
  multicolor, multicolor_glass: glass, christmas, new_year: newYear, summer,
  carnival, fathers_day: fathersDay, mothers_day: mothersDay, easter, sao_joao: saoJoao,
};
