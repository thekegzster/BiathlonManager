# Course and shooting format of each race type. ski_km is per lap.
RACE_FORMATS <- local({
  psps <- c("prone", "stand", "prone", "stand")
  ppss <- c("prone", "prone", "stand", "stand")
  ps   <- c("prone", "stand")

  fmt <- function(men_km, women_km, laps, shoots, penalty, spares = 0L) {
    list(ski_km = c(M = men_km, W = women_km), ski_laps = laps, shoots = shoots,
         penalty = penalty, relay_spares = spares)
  }

  list(
    IN  = fmt(4,    3,   5, psps, 60),
    SI  = fmt(3,    2.5, 5, psps, 45),
    SP  = fmt(3.33, 2.5, 3, ps,   25),
    PU  = fmt(2.5,  2,   5, ppss, 25),
    MS  = fmt(3,    2.5, 5, ppss, 25),
    M6  = fmt(3,    2.5, 5, ppss, 25),
    RL  = fmt(2.5,  2,   3, ps,   25, spares = 3L),
    MX  = fmt(2.5,  2,   3, ps,   25, spares = 3L),
    SMX = fmt(1.5,  1.5, 2, ps,   13, spares = 3L)
  )
})

# In a single mixed relay the two take turns and go twice. A turn ends with the
# standing shooting, only the last one has another lap to the finish. Laps by turn:
SMX_TURNS <- c(2L, 2L, 2L, 3L)

getRaceDetails <- function(race_type) {
  RACE_FORMATS[[race_type]] %||% stop("Unknown race_type: ", race_type)
}

# Largest allowed field (Inf when the race has no limit)
is_mass_start <- function(race_type) race_type %in% c("MS", "M6")

field_cap_for <- function(race_type) switch(race_type, MS = 30, M6 = 60, Inf)
