// Оттенки, которые в тёмной теме должны поменяться, берутся из CSS-переменных (src/index.css):
// классы в компонентах те же, а .dark на <html> подменяет значения. Заливки под белым текстом
// (teal-600/700, red-600, amber-400) в список не входят и в обеих темах одинаковые.
const themed = (name, shades) =>
  Object.fromEntries(shades.map(shade => [shade, `rgb(var(--${name}-${shade}) / <alpha-value>)`]))

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Заголовки с засечками — тон юридического документа; Georgia есть в Windows и macOS, загрузка шрифтов не нужна.
      fontFamily: { display: ["Georgia", '"PT Serif"', '"Times New Roman"', "serif"] },
      colors: {
        paper: "rgb(var(--paper) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        slate: themed("slate", [300, 400, 500, 600, 700, 800, 900]),
        stone: themed("stone", [50, 100, 200, 300, 400]),
        teal: themed("teal", [50, 100, 200, 300, 800, 900]),
        amber: themed("amber", [50, 100, 200, 300, 700, 800, 900, 950]),
        red: themed("red", [50, 700, 800, 900]),
      },
    },
  },
}
