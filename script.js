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

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Split the name into letters so they can slide in one after another
const nameHeading = document.querySelector("h1");

if (!reduceMotion) {
    const name = nameHeading.textContent;
    let position = 0;
    nameHeading.setAttribute("aria-label", name);
    nameHeading.textContent = "";
    name.split(" ").forEach((text, index) => {
        const word = document.createElement("span");
        word.className = "word";
        word.setAttribute("aria-hidden", "true");
        [...text].forEach((character) => {
            const letter = document.createElement("span");
            letter.className = "letter";
            letter.textContent = character;
            letter.style.setProperty("--i", position++);
            word.append(letter);
        });
        if (index > 0) nameHeading.append(" ");
        nameHeading.append(word);
    });
}

// Buttons fill with colour from the point where the pointer enters or leaves
document.querySelectorAll(".button").forEach((button) => {
    const setPoint = (event) => {
        const box = button.getBoundingClientRect();
        button.style.setProperty("--x", `${event.clientX - box.left}px`);
        button.style.setProperty("--y", `${event.clientY - box.top}px`);
    };
    button.addEventListener("pointerenter", setPoint);
    button.addEventListener("pointerleave", setPoint);
});

// Turn the photo gently towards the mouse
const profile = document.querySelector("#profile");
const portrait = document.querySelector(".portrait");

if (!reduceMotion && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    profile.addEventListener("pointermove", (event) => {
        const box = portrait.getBoundingClientRect();
        const x = (event.clientX - box.left - box.width / 2) / window.innerWidth;
        const y = (event.clientY - box.top - box.height / 2) / window.innerHeight;
        portrait.style.setProperty("--tilt-x", `${(-y * 8).toFixed(2)}deg`);
        portrait.style.setProperty("--tilt-y", `${(x * 8).toFixed(2)}deg`);
    });
    profile.addEventListener("pointerleave", () => {
        portrait.style.setProperty("--tilt-x", "0deg");
        portrait.style.setProperty("--tilt-y", "0deg");
    });
}

// Bring in content below the screen as it scrolls into view, one item after another

if (!reduceMotion && "IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver((entries) => {
        entries.filter((entry) => entry.isIntersecting).forEach((entry, index) => {
            entry.target.style.transitionDelay = `${Math.min(index * 110, 550)}ms`;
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

function switchTheme(theme, button) {
    const root = document.documentElement;
    const apply = () => {
        root.dataset.theme = theme;
        showThemeState();
    };

    if (reduceMotion || !document.startViewTransition) {
        apply();
        return;
    }

    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

    root.classList.add("theme-switching");
    const transition = document.startViewTransition(apply);
    transition.ready.then(() => {
        root.animate(
            { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
            { duration: 900, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" }
        );
    }).catch(() => {});
    transition.finished.finally(() => root.classList.remove("theme-switching"));
}

themeButtons.forEach((button) => {
    button.addEventListener("click", () => {
        const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        switchTheme(theme, button);
        try {
            localStorage.setItem("theme", theme);
        } catch {
            // Storage is blocked: the choice lasts until the page is closed
        }
    });
});

showThemeState();

document.querySelectorAll(".skills").forEach((list) => {
    [...list.children].forEach((item, index) => item.style.setProperty("--i", index));
});

// Thin line under the top bar that shows how far you have scrolled
const progressLine = document.createElement("div");
progressLine.className = "scroll-progress";
document.querySelector("header").append(progressLine);

function updateProgress() {
    const distance = document.documentElement.scrollHeight - window.innerHeight;
    progressLine.style.setProperty("--progress", distance > 0 ? Math.min(window.scrollY / distance, 1) : 0);
}

window.addEventListener("scroll", updateProgress, { passive: true });
window.addEventListener("resize", updateProgress);
updateProgress();

// Sound wave behind the intro: it swells near the mouse
const canvas = document.createElement("canvas");
canvas.className = "sound-wave";
canvas.setAttribute("aria-hidden", "true");
profile.prepend(canvas);

const context = canvas.getContext("2d");
const waves = [
    { height: 38, length: 0.013, speed: 1.1, opacity: 0.8 },
    { height: 30, length: 0.021, speed: -1.5, opacity: 0.5 },
    { height: 40, length: 0.008, speed: 0.7, opacity: 0.35 },
    { height: 22, length: 0.032, speed: 2.1, opacity: 0.3 },
];
const pointer = { x: 0, strength: 0, target: 0 };
let waveWidth = 0;
let waveHeight = 0;
let waveFrame = 0;

function resizeWave() {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    waveWidth = profile.clientWidth;
    waveHeight = profile.clientHeight;
    canvas.width = waveWidth * scale;
    canvas.height = waveHeight * scale;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    drawWave(performance.now());
}

function drawWave(now) {
    const time = now / 1000;
    const middle = waveHeight - 52;
    pointer.strength += (pointer.target - pointer.strength) * 0.05;

    context.clearRect(0, 0, waveWidth, waveHeight);
    context.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--accent");
    context.lineWidth = 1.5;

    waves.forEach((wave) => {
        context.globalAlpha = wave.opacity;
        context.beginPath();
        for (let x = 0; x <= waveWidth; x += 4) {
            const edges = Math.sin((x / waveWidth) * Math.PI);
            const pulse = 0.6 + 0.4 * Math.sin(x * 0.006 - time * 0.9);
            const near = Math.exp(-(((x - pointer.x) / 140) ** 2)) * pointer.strength;
            const ripple = Math.sin(x * 0.07 - time * 7) * near * 14;
            const y = middle + Math.sin(x * wave.length + time * wave.speed) * wave.height * edges * pulse + ripple;
            if (x === 0) context.moveTo(x, y);
            else context.lineTo(x, y);
        }
        context.stroke();
    });
}

function animateWave(now) {
    drawWave(now);
    waveFrame = requestAnimationFrame(animateWave);
}

new ResizeObserver(resizeWave).observe(profile);

if (reduceMotion) {
    // No movement: redraw only when the colours change
    new MutationObserver(() => drawWave(0)).observe(document.documentElement, { attributeFilter: ["data-theme"] });
} else {
    // Run only while the intro is on screen
    new IntersectionObserver(([entry]) => {
        cancelAnimationFrame(waveFrame);
        if (entry.isIntersecting) waveFrame = requestAnimationFrame(animateWave);
    }).observe(profile);

    profile.addEventListener("pointermove", (event) => {
        pointer.x = event.clientX - profile.getBoundingClientRect().left;
        pointer.target = 1;
    });
    profile.addEventListener("pointerleave", () => {
        pointer.target = 0;
    });
}
