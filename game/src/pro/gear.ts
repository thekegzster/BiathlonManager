// Things that change the rules for as long as a career lasts, and sponsors who want something back.
import { pickSome } from "../core/rng.ts";

export interface Gear {
  name: string;
  text: string;
  price: number;
  icon: string;
  /** Only on offer once it has been earned. */
  locked?: string;
}
export const GEAR: Record<string, Gear> = {
  wax: { name: "Grandma's wax", text: "Cards on climbs win 1s more", price: 200, icon: "wax" },
  hat: { name: "Lucky bobble hat", text: "Your first miss in every race hits after all", price: 250, icon: "hat" },
  whistle: { name: "Coach's old whistle", text: "Draw 2 more cards after every shooting", price: 190, icon: "whistle" },
  thermos: { name: "Dented thermos", text: "Taking it easy brings back 4 more legs", price: 210, icon: "cup" },
  necklace: { name: "Cowbell necklace", text: "Every stretch: +0.4s for each rival near you", price: 220, icon: "bell" },
  glasses: { name: "Yellow glasses", text: "Bigger targets", price: 240, icon: "glasses" },
  socks: { name: "Unwashed socks", text: "Whoever is right behind you loses 1s a stretch", price: 195, icon: "sock" },
  poles: { name: "Carbon poles", text: "Cards on flats win 1s more", price: 200, icon: "ski" },
  magnet: { name: "Fridge magnet", text: "Bad cards in your hand cost nothing", price: 170, icon: "magnet" },
  honey: { name: "Jar of honey", text: "Start every race with 15 more legs", price: 200, icon: "honey" },
  rope: { name: "Tow rope", text: "Slipstream cards win 1.2s more", price: 200, icon: "rope" },
  drum: { name: "Tiny drum", text: "Every third card in a race wins 2.5s more", price: 240, icon: "drum" },
  candle: { name: "Sauna candle", text: "Resting gives 20 more energy", price: 150, icon: "candle" },
  coin: { name: "Two-headed coin", text: "One more card to choose from after races", price: 160, icon: "coin" },
  boots: { name: "Broken-in boots", text: "Cards that cost 4 legs or less win 0.7s more", price: 225, icon: "boot" },
  sketch: { name: "Course sketch", text: "See the whole lap, even in fog", price: 120, icon: "map" },
  harmonica: { name: "Harmonica", text: "Pulse -4 on every stretch", price: 220, icon: "note" },
  scarf: { name: "Very long scarf", text: "Once a race, empty legs get 30 back", price: 190, icon: "scarf" },
  sled: { name: "Kid's sled", text: "+2.5s on every downhill, just like that", price: 225, icon: "sled" },
  stone: { name: "Stone from home", text: "Bad races cost a third less trust", price: 170, icon: "stone" },
  sticker: { name: "Moose sticker", text: "Your first attack in every race is free and counts double", price: 250, icon: "moose", locked: "moose" },
  bolt: { name: "Golden bolt", text: "Five hits: +5s on the next stretch", price: 270, icon: "target", locked: "bolt" },
  medal: { name: "Chocolate medal", text: "+1s on every stretch of a final", price: 250, icon: "coin", locked: "medal" },
};
export interface Sponsor {
  name: string;
  wish: string;
  /** For every race, and at once. */
  pay: number;
  now?: number;
  icon: string;
}
export const SPONSORS: Record<string, Sponsor> = {
  cheese: { name: "Moose Cheese Dairy", wish: "You eat a wheel before every race: 10 fewer legs", pay: 20, icon: "cheese" },
  alarm: { name: "Early Bird Alarm Clocks", wish: "Attack on the first stretch, or no money", pay: 17, icon: "clock" },
  loud: { name: "Loud Socks Ltd", wish: "They play music at the start: pulse +25", pay: 16, icon: "sock" },
  tv: { name: "Channel 6", wish: "Only pays if you leave the first range in the top 8", pay: 33, icon: "tv" },
  fizz: { name: "Fizz-O Lemonade", wish: "Sugar! +0.6s a card on the first lap, -0.6s on the last", pay: 16, icon: "cup" },
  bank: { name: "Honest Olaf's Bank", wish: "Money now, and 14 back after every race", pay: -14, now: 140, icon: "coin" },
  umbrella: { name: "Umbrella Barn", wish: "You race with an umbrella: nothing extra on downhills", pay: 19, icon: "umbrella" },
  library: { name: "The Silent Library", wish: "Only one attack on each stretch", pay: 22, icon: "book" },
};
export const MOST_SPONSORS = 2;
export const offerGear = (n: number, own: string[], unlocked: string[]): string[] =>
  pickSome(Object.keys(GEAR).filter((id) => !own.includes(id) && (!GEAR[id].locked || unlocked.includes(GEAR[id].locked!))), n);
