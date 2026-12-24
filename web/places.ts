import { city } from "./pieces"

// Big cities and everyday names that the browser's own list leaves out.
const others = Object.entries({
  "America/New_York": "Boston,Washington DC,Philadelphia,Miami,Atlanta,Orlando,Tampa,Charlotte,Raleigh,Pittsburgh,Baltimore,Cleveland,Columbus,Cincinnati,Eastern Time",
  "America/Chicago": "Dallas,Houston,Austin,San Antonio,Minneapolis,St Louis,Kansas City,New Orleans,Nashville,Memphis,Milwaukee,Oklahoma City,Omaha,Central Time",
  "America/Denver": "Salt Lake City,Albuquerque,Santa Fe,Colorado Springs,Mountain Time",
  "America/Phoenix": "Tucson,Arizona",
  "America/Los_Angeles": "San Francisco,San Diego,San Jose,Seattle,Portland,Las Vegas,Sacramento,Oakland,Pacific Time",
  "America/Anchorage": "Alaska Time",
  "Pacific/Honolulu": "Maui,Hawaii Time",
  "America/Toronto": "Montreal,Ottawa,Quebec City",
  "America/Edmonton": "Calgary,Banff",
  "America/Mexico_City": "Guadalajara,Oaxaca",
  "America/Cancun": "Playa del Carmen,Tulum",
  "America/Bogota": "Medellin,Cartagena",
  "America/Lima": "Cusco",
  "America/Sao_Paulo": "Rio de Janeiro,Brasilia",
  "Europe/London": "Edinburgh,Manchester,Glasgow,Liverpool",
  "Europe/Lisbon": "Porto",
  "Europe/Madrid": "Barcelona,Seville,Valencia",
  "Europe/Paris": "Lyon,Nice,Marseille",
  "Europe/Berlin": "Munich,Frankfurt,Hamburg,Cologne",
  "Europe/Zurich": "Geneva,Basel",
  "Europe/Rome": "Milan,Florence,Venice,Naples",
  "Europe/Kyiv": "Kyiv,Lviv",
  "Europe/Istanbul": "Ankara",
  "Africa/Johannesburg": "Cape Town",
  "Africa/Lagos": "Abuja",
  "Asia/Jerusalem": "Tel Aviv",
  "Asia/Riyadh": "Jeddah,Mecca",
  "Asia/Dubai": "Abu Dhabi",
  "Asia/Karachi": "Lahore,Islamabad",
  "Asia/Kolkata": "Mumbai,Delhi,Bengaluru,Bangalore,Chennai,Hyderabad,Kolkata,Goa",
  "Asia/Kathmandu": "Kathmandu",
  "Asia/Bangkok": "Phuket,Chiang Mai",
  "Asia/Ho_Chi_Minh": "Ho Chi Minh,Hanoi,Da Nang",
  "Asia/Makassar": "Bali,Denpasar",
  "Asia/Shanghai": "Beijing,Shenzhen,Guangzhou",
  "Asia/Tokyo": "Osaka,Kyoto,Sapporo",
  "Asia/Seoul": "Busan",
  "Australia/Sydney": "Canberra",
  "Australia/Brisbane": "Gold Coast,Cairns",
  "Pacific/Auckland": "Wellington,Christchurch,Queenstown",
  UTC: "UTC,GMT",
}).flatMap(([zone, names]) => names.split(",").map(name => ({ name, zone })))
const usual = ["America/New_York","America/Chicago","America/Denver","America/Los_Angeles","Europe/London"]
const plain = (s: string) => " " + s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\d]+/gu, " ").trim().toLowerCase()

// Up to five places. Before anything is typed, that's this device's zone, the current one and a few usual ones.
export function places(query: string, current: string, device: string) {
  const named = (zone: string) => ({ name: city(zone), zone }), word = plain(query)
  if (word === " ") return [...new Set([device, current, ...usual])].slice(0,5).map(named)
  const rest = Intl.supportedValuesOf("timeZone").filter(z => !usual.includes(z))
  const found = [...usual.map(named), ...others, ...rest.map(named)].filter(p => plain(p.name).includes(word))
  return [...found.filter(p => plain(p.name).startsWith(word)), ...found.filter(p => !plain(p.name).startsWith(word))].slice(0,5)
}
