// Aplica o tema guardado antes da primeira pintura, para o painel nÃ£o piscar no tema errado. Roda sÃ­ncrono no <head>,
// antes do React; por ser servido pela prÃ³pria origem, passa pela CSP (default-src 'self') sem 'unsafe-inline'. A chave
// e os nomes sÃ£o os de src/features/theme-switch/model/theme.ts, e o teste deste arquivo confere que nÃ£o se separam.
(function () {
    try {
        if (localStorage.getItem("frevo-theme") === "light") document.documentElement.dataset.theme = "light";
    } catch (error) {
        // Sem armazenamento, fica o tema padrÃ£o.
    }
})();
