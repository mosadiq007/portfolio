const menuButton = document.querySelector(".hamburger-icon");
const menuLinks = document.querySelector(".menu-links");

function setMenu(open) {
    menuButton.classList.toggle("open", open);
    menuLinks.classList.toggle("open", open);
    menuButton.setAttribute("aria-expanded", open);
}

menuButton.addEventListener("click", () => {
    setMenu(!menuLinks.classList.contains("open"));
});

// Close the menu after choosing a section
menuLinks.addEventListener("click", (event) => {
    if (event.target.closest("a")) setMenu(false);
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menuLinks.classList.contains("open")) {
        setMenu(false);
        menuButton.focus();
    }
});

// Fade in content below the screen as it scrolls into view
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (!reduceMotion && "IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("visible");
            revealObserver.unobserve(entry.target);
        });
    }, { rootMargin: "0px 0px -8% 0px" });

    const items = "section:not(#profile) h2, .section-body > :not(.timeline), .timeline li";
    document.querySelectorAll(items).forEach((item) => {
        if (item.getBoundingClientRect().top < window.innerHeight) return;
        item.classList.add("reveal");
        revealObserver.observe(item);
    });
}

// Highlight the current section in the menu
const sections = [...document.querySelectorAll("main section")];
const sectionLinks = document.querySelectorAll(".nav-links a, .menu-links a");

function updateActiveLink() {
    const line = window.innerHeight * 0.4;
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const current = atBottom
        ? sections[sections.length - 1]
        : sections.filter((section) => section.getBoundingClientRect().top <= line).pop();

    sectionLinks.forEach((link) => {
        const active = Boolean(current) && link.getAttribute("href") === `#${current.id}`;
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
    });
}

window.addEventListener("scroll", updateActiveLink, { passive: true });
window.addEventListener("resize", updateActiveLink);
updateActiveLink();

// Dark mode: the script in <head> sets the starting theme
const themeButtons = document.querySelectorAll(".theme-toggle");

function showThemeState() {
    const dark = document.documentElement.dataset.theme === "dark";
    themeButtons.forEach((button) => button.setAttribute("aria-pressed", dark));
}

themeButtons.forEach((button) => {
    button.addEventListener("click", () => {
        const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        document.documentElement.dataset.theme = theme;
        try {
            localStorage.setItem("theme", theme);
        } catch {
            // Storage is blocked: the choice lasts until the page is closed
        }
        showThemeState();
    });
});

showThemeState();
