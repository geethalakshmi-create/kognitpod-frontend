class KognitPodBrand extends HTMLElement {
  connectedCallback() {
    const link = document.createElement("a");
    link.className = "brand";
    link.href = this.getAttribute("href") || "./";
    link.setAttribute("aria-label", "KognitPod home");

    const mark = document.createElement("img");
    mark.className = "brand-mark";
    mark.src = this.getAttribute("mark-src") || "assets/kognitpod-mark.svg";
    mark.width = 26;
    mark.height = 26;
    mark.alt = "";

    const name = document.createElement("span");
    name.className = "brand-name";
    name.textContent = "KognitPod";

    link.append(mark, name);
    this.replaceChildren(link);
  }
}

customElements.define("kognitpod-brand", KognitPodBrand);
