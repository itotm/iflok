// Texts of the site in Italian and English. The 2010 game keeps its own
// screens, drawn in English as they were.

import { load, save } from "./storage.ts";

export type Lang = "it" | "en";

const DICT = {
  it: {
    navClassic: "2010", navEditor: "Editor", navModern: "Moderno",
    backToSite: "Torna al sito",
    loading: "Caricamento…",
    tiltDenied: "Senza il permesso per i sensori di movimento l'inclinazione non funziona: uso il d-pad.",
    tiltCentre: "Ricentra l'inclinazione",
    modernTitle: "iFlok moderno",
    modernText: "Quaranta livelli nuovi, dal primo prato alla grande fattoria: ogni livello ha qualcosa che i precedenti non hanno. I primi {0} sono aperti, gli altri si sbloccano vincendo.",
    modernLocked: "Livello {0}, da sbloccare: vinci prima il {1}.",
    medals: "Medaglie: facile, normale, difficile", levelOf: "Livello {0}: {1}", noMedal: "nessuna", wonNoMedal: "vinto",
    medal_gold: "oro", medal_silver: "argento", medal_bronze: "bronzo",
    updateReady: "C'è una nuova versione di iFlok.", updateNow: "Aggiorna",
    loadFailed: "Non riesco a caricare questa pagina.", reload: "Ricarica",
    install: "Installa l'app",
    installHint: "Si installa sul telefono, sul tablet o sul PC e funziona anche senza rete.",
    installIos: "Per installarla su iPhone o iPad: tocca Condividi, poi «Aggiungi alla schermata Home». Funziona anche senza rete.",
  },
  en: {
    navClassic: "2010", navEditor: "Editor", navModern: "Modern",
    backToSite: "Back to the site",
    loading: "Loading…",
    tiltDenied: "Tilt needs permission for the motion sensors: switching to the d-pad.",
    tiltCentre: "Recentre the tilt",
    modernTitle: "Modern iFlok",
    modernText: "Forty new levels, from the first meadow to the big farm: every level has something the ones before it do not have. The first {0} are open, winning unlocks the others.",
    modernLocked: "Level {0}, to be unlocked: win level {1} first.",
    medals: "Medals: easy, normal, hard", levelOf: "Level {0}: {1}", noMedal: "none", wonNoMedal: "won",
    medal_gold: "gold", medal_silver: "silver", medal_bronze: "bronze",
    updateReady: "A new version of iFlok is available.", updateNow: "Update",
    loadFailed: "This page could not be loaded.", reload: "Reload",
    install: "Install the app",
    installHint: "It installs on phones, tablets and PCs, and works offline too.",
    installIos: "To install it on iPhone or iPad: tap Share, then “Add to Home Screen”. It works offline too.",
  },
} satisfies Record<Lang, Record<string, string>>;

export type TextKey = keyof (typeof DICT)["it"];

function initialLang(): Lang {
  const saved = load<string | null>("lang", null);
  if (saved === "it" || saved === "en") return saved;
  return typeof navigator !== "undefined" && !navigator.language.toLowerCase().startsWith("it") ? "en" : "it";
}

class I18n {
  lang = $state<Lang>(initialLang());

  t = (key: TextKey, ...args: (string | number)[]): string =>
    DICT[this.lang][key].replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? ""));

  set(lang: Lang): void {
    this.lang = lang;
    save("lang", lang);
    document.documentElement.lang = lang;
  }
}

export const i18n = new I18n();
if (typeof document !== "undefined") document.documentElement.lang = i18n.lang;
