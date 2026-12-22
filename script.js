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
