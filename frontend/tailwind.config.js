export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Заголовки с засечками — тон юридического документа; Georgia есть в Windows и macOS, загрузка шрифтов не нужна.
      fontFamily: { display: ["Georgia", '"PT Serif"', '"Times New Roman"', "serif"] },
      colors: { paper: "#f7f4ee" },
    },
  },
}
