/**
 * Registers the service worker for PWA support.
 * Should only be called in the browser environment.
 */
export function registerServiceWorker(): void {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator)
  ) {
    return;
  }

  const register = () => {
    navigator.serviceWorker.register("/sw.js").then(
      (registration) => {
        if (process.env.NODE_ENV === "development") {
          console.log("SW registered:", registration.scope);
        }
      },
      (error) => {
        if (process.env.NODE_ENV === "development") {
          console.error("SW registration failed:", error);
        }
      }
    );
  };

  // This runs from a React effect, after hydration — by which point the page's
  // load event has usually already fired, and a "load" listener added now would
  // never run. Register immediately in that case; otherwise wait for load so
  // registration doesn't compete with the page's own resources.
  if (document.readyState === "complete") {
    register();
  } else {
    window.addEventListener("load", register, { once: true });
  }
}
