import { shift, week, type Kind } from "../src/habits"
import type { Store } from "../src/store"

export function sample(store: Store) {
  const today = store.settings().today
  const rows: [string,string,string,Kind,number,number,number,number,string?][] = [
    ["Shower", "shower", "blue", "check", 1, 1, 1, 12],
    ["Walk outside", "sneaker-move", "green", "minutes", 30, 10, 20, 4],
    ["Read", "book-open-text", "purple", "minutes", 20, 10, 20, 8],
    ["Drink water", "drop", "cyan", "count", 8, 1, 5, 2, "glasses"],
    ["Stretch", "person-simple-tai-chi", "orange", "check", 1, 1, 1, 5],
    ["Journal", "notebook", "pink", "check", 1, 1, 0, 0],
  ]
  let seed = 6392
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647)
  rows.forEach(([name, icon, color, kind, goal, step, value, streak, unit = ""], i) => {
    const count = 120 - i*8
    store.change(crypto.randomUUID(), {
      type: "save", name, icon, color, kind, goal, step, unit, from: shift(today,-count), days: week,
    })
    const { id } = store.snapshot().activities.at(-1)!
    const missed = streak + Number(value < goal)
    for (let n = 0; n <= count; n++) {
      const logged = n < missed || n % 7 === 2 || n % 14 === 7 || (n > missed && random() > .23 + i * .08)
      const amount = !n ? value : logged ? goal : random() < .6 ? Math.floor(goal * random()) : 0
      if (amount) store.change(crypto.randomUUID(), { type: "log", id, day: shift(today,-n), value: amount, expected: 0 })
    }
  })
}
