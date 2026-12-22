export const TITLES = [
  { min: 1, title: "🪛 بوبول", photoId: "AgACAgQAAxkBAAIEqWrA1B25BirHy57FxJQIebPoOfSqAAIUEGsblwQJUqUNjRZjKe5xAQADAgADeQADPQQ" },
  { min: 5, title: "🐭 دول موشی", photoId: "AgACAgQAAxkBAAIDVmq3CEKCerE3yj4IK0toOYzkWaEeAAIEEGsbuJu4URktSQjpQUnNAQADAgADeQADPQQ" },
  { min: 10, title: "🚬 بهمن دول", photoId: "AgACAgQAAxkBAAIDWGq3CF1txIuGgoq-LUt423DF2kFyAAIIEGsbuJu4Ud4HuB1Yip8FAQADAgADeQADPQQ" },
  { min: 15, title: "🍦 دول عروسکی", photoId: "AgACAgQAAxkBAAIFvGsEeAJQFr-nP6QXmjPiFbUuk8nVAAJzEWsbIVooUCYvf2gw-g7LAQADAgADeQADPQQ" },
  { min: 20, title: "🕊️ دول کفتری", photoId: "AgACAgQAAxkBAAIHJGsgLTRDZaShC_XqNoMfKG4U9VG3AAKpF2sbDW0BUelS44STOFdAAQADAgADeQADPQQ" },
  { min: 30, title: "🍆 دول کلفت", photoId: "AgACAgQAAxkBAAIDXmq3CLZObbSdW6rXB5k3JrCDzAT7AAIJEGsbuJu4UYoULRK63b46AQADAgADeQADPQQ" },
  { min: 40, title: "🛖 چول", photoId: "AgACAgQAAxkBAAIDYGq3CNEiKpnahJQppDK0EcePd3acAAIKEGsbuJu4UeotwbaH1RZjAQADAgADeQADPQQ" },
  { min: 50, title: "🐉 دول دراگون", photoId: "AgACAgQAAxkBAAIDYmq3CO1cRtJyFw6MOtJh8B0N3Vi8AAILEGsbuJu4UQAB59HVpkIKxwEAAwIAA3kAAz0E" },
  { min: 60, title: "🎧 دول کاگانی", photoId: "AgACAgQAAxkBAAIFumsEdV6uTFoWl7ShiN2l65jUJVmTAAJuEWsbIVooUF0xkdo5BIBQAQADAgADeQADPQQ" },
  { min: 70, title: "🚀 دول موشکی", photoId: "AgACAgQAAxkBAAIDZmq3CSDhwCy1xQhInov0VlQ2xUl1AAIOEGsbuJu4UUIRL_9NfGniAQADAgADeQADPQQ" },
  { min: 80, title: "🫏 دول خر", photoId: "AgACAgQAAxkBAAIDaGq3CTXEnIpPZtt9mgNVfkBZZZpSAAIPEGsbuJu4UUnFAmqOcZqwAQADAgADeQADPQQ" },
  { min: 90, title: "👃🏾 دول سینز", photoId: "AgACAgQAAxkBAAIHJmsgLUlE1IywnfBIEiYzdzTWDiPcAAKqF2sbDW0BUcZEwvvywWsEAQADAgADeAADPQQ" },
  { min: 100, title: "👑 سالار", photoId: "AgACAgQAAxkBAAIHImsgLMQyPOFPocbbNmWkWxXtGsztAAKnF2sbDW0BUUWmhscG74huAQADAgADeQADPQQ" }
];

export function getTitle(size) {
  let current = TITLES[0];
  for (const t of TITLES) {
    if (size >= t.min) {
      current = t;
    }
  }
  return current;
}

export function getNextTitle(size) {
  for (const t of TITLES) {
    if (size < t.min) {
      return t;
    }
  }
  return null;
}
