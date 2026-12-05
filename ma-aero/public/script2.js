const navlinks = document.getElementById("navLinks");

function openMenu() {
    if (navlinks) navlinks.style.right = "0";
}

function closeMenu() {
    if (navlinks) navlinks.style.right = "-220px";
}

const whyTabMessages = {
    quality: "All products sold and managed by MA AERO meet stringent aviation quality standards with full traceability and certified documentation.",
    delivery: "With responsive dispatch and a global logistics network, we help keep your fleet moving and minimize aircraft downtime.",
    flexible: "From outright sales and exchanges to loan/lease programs, repair management, and surplus stock solutions, we tailor support to your operation."
};

function switchWhyTab(tabKey, buttonEl) {
    const tabs = document.querySelectorAll(".why-tab");
    tabs.forEach(tab => tab.classList.remove("active"));
    if (buttonEl) buttonEl.classList.add("active");

    const panel = document.getElementById("why-tab-content");
    if (panel && whyTabMessages[tabKey]) {
        panel.textContent = whyTabMessages[tabKey];
    }
}

function toggleCapability(headerEl) {
    const row = headerEl.parentElement;
    if (!row) return;
    row.classList.toggle("open");
    const icon = headerEl.querySelector(".cap-toggle");
    if (icon) {
        icon.textContent = row.classList.contains("open") ? "−" : "+";
    }
}
