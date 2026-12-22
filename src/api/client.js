import { KognitPod, ApiError } from "./kognitpod-api.js";

const api = new KognitPod({
  baseUrl: "https://kognitpod.onrender.com",
  onUnauthorized({ path }) {
    if (path === "/auth/login" || path === "/auth/register") return;
    try {
      api.logout();
      if (!api.isTokenPersisted()) throw new Error("The saved session could not be removed.");
    } catch (error) {
      console.error("Could not clear the expired session:", error);
      window.alert("Your session expired, but this browser could not clear it. Please check your browser storage settings.");
      return;
    }
    if (!window.location.pathname.endsWith("/index.html") && !window.location.pathname.endsWith("/")) {
      window.location.assign("./index.html#sign-in");
    }
  }
});

export { api, ApiError };