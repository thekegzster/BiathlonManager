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
export const SPEED_OVERALL = 0.06; // of the overall rating, for a point of shooting speed
export const shootingRating = (a: Shooter): number => shootingFrom((a.prone_rating + a.stand_rating) / 2, a.shoot_speed_rating);
