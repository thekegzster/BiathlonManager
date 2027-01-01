import { clamp } from "./util.ts";

// Shooting is one rating with three parts. Hitting counts most, lying down and standing up; being
// quick on the mat helps a little.
interface Shooter {
  prone_rating: number;
  stand_rating: number;
  shoot_speed_rating: number;
}
const ACCURACY = 0.8, SPEED = 0.2;
/** `accuracy`: how well they hit, prone and standing together. */
export const shootingFrom = (accuracy: number, speed: number): number => ACCURACY * accuracy + SPEED * speed;
/** Shots after getting quicker by this many rating points. */
export const quicker = (shots: number[], points: number): number[] => points ? shots.map((s) => s * (1 - 0.005 * points)) : shots;
export const shootingRating = (a: Shooter): number => shootingFrom((a.prone_rating + a.stand_rating) / 2, a.shoot_speed_rating);

// ---- Skiing ------------------------------------------------------------------

/** How much faster a rating point makes them, in percent: the best are much closer together. From the real athletes. */
const pointWorth = (rating: number) => rating >= 75 ? 0.25 : rating >= 60 ? 0.4 : 1.4;
/** The skiing rating of somebody who is so many percent faster than usual; on a great day it can go past 99. */
export function skiOnTheDay(rating: number, faster: number): number {
  const STEP = 0.1; // rating points
  let left = Math.abs(faster), now = rating;
  while (left > 0 && now > 1) { left -= STEP * pointWorth(now); now += STEP * Math.sign(faster); }
  return now;
}

// ---- Overall -----------------------------------------------------------------

interface Rated extends Shooter { ski_rating: number }
/** What a rating point is worth in the overall rating. */
export const OVR_WEIGHTS = { ski: 0.77, prone: 0.17, stand: 0.17 };
const SPEED_OVERALL = 0.06;
// Set by comparing the overall rating with the results of simulated races
const SLOW = { from: 72, fully: 62, apart: 10, costs: 0.15 }, WILD = { apart: 20, costs: 0.3 };
/**
 * How much the overall rating is below what its parts add up to. One strong side can't make up for a
 * weak one: a slow skier is out of it even without a miss, and so is a fast one who keeps missing.
 */
export function lopsided(a: Rated): number {
  const ahead = shootingRating(a) - a.ski_rating;
  return SLOW.costs * Math.max(0, ahead - SLOW.apart) * clamp((SLOW.from - a.ski_rating) / (SLOW.from - SLOW.fully), 0, 1) + WILD.costs * Math.max(0, -ahead - WILD.apart);
}
/** The overall rating once somebody has these ratings instead. */
export function overallAfter(a: Rated & { overall_rating: number }, to: Rated): number {
  return a.overall_rating + OVR_WEIGHTS.ski * (to.ski_rating - a.ski_rating) + OVR_WEIGHTS.prone * (to.prone_rating - a.prone_rating) + OVR_WEIGHTS.stand * (to.stand_rating - a.stand_rating) +
    SPEED_OVERALL * (to.shoot_speed_rating - a.shoot_speed_rating) - (lopsided(to) - lopsided(a));
}
