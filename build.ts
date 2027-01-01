import { copyFileSync, cpSync, readFileSync, rmSync, writeFileSync } from "node:fs"

process.chdir(import.meta.dir)
rmSync("dist", { recursive: true, force: true })
cpSync("public", "dist", { recursive: true })
const notices = ["@phosphor-icons/core/LICENSE", "@simplewebauthn/browser/LICENSE.md"]
for (const [pkg, file, target] of [
  ["@fontsource-variable/dm-sans", "dm-sans-latin-standard-normal", "dm"],
  ["@fontsource/jersey-10", "jersey-10-latin-400-normal", "lcd"],
]) {
  notices.push(pkg + "/LICENSE")
  copyFileSync(`node_modules/${pkg}/files/${file}.woff2`, `dist/${target}.woff2`)
}
writeFileSync("dist/licenses.txt", notices.map(path => readFileSync("node_modules/" + path, "utf8")).join("\n\n"))

const regular = `gear-six calendar-blank plus minus caret-left caret-right caret-down x
  pencil-simple archive lock-key
  fingerprint-simple dots-six-vertical wifi-slash trash`.split(/\s+/)
const symbols = []
for (const [weight, names] of Object.entries({ regular, bold: ["plus", "minus", "check"], fill: ["fire"] })) {
  for (const name of names) {
    const id = name + (weight === "regular" ? "" : "-" + weight)
    const svg = readFileSync(`node_modules/@phosphor-icons/core/assets/${weight}/${id}.svg`, "utf8")
    symbols.push(svg.replace("<svg ", `<symbol id="${id}" `).replace("</svg>", "</symbol>"))
  }
}
writeFileSync("dist/icons.svg", '<svg xmlns="http://www.w3.org/2000/svg">' + symbols.join("") + "</svg>")

const result = await Bun.build({
  entrypoints: ["web/app.ts", "web/app.css"], target: "browser", external: ["/*"], outdir: "dist", minify: true,
})
if (!result.success) throw new AggregateError(result.logs, "Failed to build Daymark")

// Browsers keep these files for good. A changed file gets a new address, so none shows an old one.
for (const page of ["manifest.webmanifest", "app.css", "app.js", "index.html"]) {
  const text = readFileSync("dist/" + page, "utf8")
  writeFileSync("dist/" + page, text.replace(/\/([\w-]+\.(?:svg|webp|png|woff2|css|js))/g, (url, file) =>
    url + "?v=" + Bun.hash(readFileSync("dist/" + file)).toString(36)))
}
