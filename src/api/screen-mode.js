import { api } from "./client.js";

export function isAccountMode() {
  return api.loggedIn && sessionStorage.getItem("kognitpod-demo-mode") !== "true";
}
