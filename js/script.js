(() => {
    const darkModeToggle = document.querySelector(".mode_toggle");
    const syncState = () => {
        darkModeToggle.setAttribute("aria-checked", document.body.classList.contains("dark-mode"));
    };
    syncState();
    darkModeToggle.addEventListener('click', () => {
        document.body.classList.toggle("dark-mode");
        localStorage.setItem(
            "modePreference",
            document.body.classList.contains("dark-mode") ? "" : "light-mode"
        );
        syncState();
    });
})();