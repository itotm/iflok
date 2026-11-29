// Installed app (PWA): service worker, the "new version" notice and the
// install button. The service worker exists only in the built site
// (pnpm build / preview), not in the development server.

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const standalone = () =>
  matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches
  || (navigator as unknown as { standalone?: boolean }).standalone === true;

class Pwa {
  /** a new version is downloaded and waits */
  updateReady = $state(false);
  /** Chrome and Edge: the browser offers its own install dialog */
  canInstall = $state(false);
  /** iPhone and iPad: installation by hand from the Share menu */
  iosHint = $state(false);
  installed = $state(false);
  private waiting: ServiceWorker | null = null;
  private prompt: InstallPrompt | null = null;
  private switching = false;

  init(): void {
    this.installed = standalone();
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    this.iosHint = ios && !this.installed;
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      this.prompt = e as InstallPrompt;
      this.canInstall = true;
    });
    window.addEventListener("appinstalled", () => {
      this.canInstall = false;
      this.installed = true;
    });
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("./sw.js").then((reg) => {
      const watch = (sw: ServiceWorker | null) => {
        if (!sw) return;
        const check = () => {
          // a waiting worker with a page already controlled = an update (not the first install)
          if (sw.state === "installed" && navigator.serviceWorker.controller) {
            this.waiting = sw;
            this.updateReady = true;
          }
        };
        sw.addEventListener("statechange", check);
        check();
      };
      watch(reg.waiting);
      reg.addEventListener("updatefound", () => watch(reg.installing));
      // look for a new version when the app comes back to the foreground
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) void reg.update().catch(() => undefined);
      });
    });
    // reload only for an update asked by the user: the first install also changes controller
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!this.switching) return;
      this.switching = false;
      location.reload();
    });
  }

  /** switches to the new version (the page reloads) */
  update(): void {
    if (!this.waiting) return;
    this.switching = true;
    this.waiting.postMessage("skipWaiting");
  }

  async install(): Promise<void> {
    const p = this.prompt;
    if (!p) return;
    this.prompt = null;
    this.canInstall = false;
    await p.prompt();
    await p.userChoice.catch(() => undefined);
  }
}

export const pwa = new Pwa();
