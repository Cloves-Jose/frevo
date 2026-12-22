// Aplica o tema guardado antes da primeira pintura, para o painel não piscar no tema errado. Roda síncrono no <head>,
// antes do React; por ser servido pela própria origem, passa pela CSP (default-src 'self') sem 'unsafe-inline'. A chave
// e os nomes são os de src/features/theme-switch/model/theme.ts, e o teste deste arquivo confere que não se separam.
(function () {
    try {
        if (localStorage.getItem("frevo-theme") === "light") document.documentElement.dataset.theme = "light";
    } catch {
        // Sem armazenamento, fica o tema padrão.
    }
})();
