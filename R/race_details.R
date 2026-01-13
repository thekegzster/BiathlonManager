#R/race_details.R
getRaceDetails <- function(race_type, gender){
  if (race_type == "IN") {
    details <- list(ski_length = 4, ski_laps = 5, num_shoot = 4,
                    shoots = c("prone","stand","prone","stand"), penalty = 60)
    if (gender == "W") details$ski_length <- 3
    return(details)
  }
  if (race_type == "SI") {
    details <- list(ski_length = 3, ski_laps = 5, num_shoot = 4,
                    shoots = c("prone","stand","prone","stand"), penalty = 45)
    if (gender == "W") details$ski_length <- 2.5
    return(details)
  }
  if (race_type == "SP") {
    details <- list(ski_length = 3.33, ski_laps = 3, num_shoot = 2,
                    shoots = c("prone","stand"), penalty = 25)
    if (gender == "W") details$ski_length <- 2.5
    return(details)
  }
  if (race_type == "PU") {
    details <- list(ski_length = 2.5, ski_laps = 5, num_shoot = 4,
                    shoots = c("prone","prone","stand","stand"), penalty = 25)
    if (gender == "W") details$ski_length <- 2
    return(details)
  }
  if (race_type %in% c("MS", "M6")) {
    details <- list(ski_length = 3, ski_laps = 5, num_shoot = 4,
                    shoots = c("prone","prone","stand","stand"), penalty = 25)
    if (gender == "W") details$ski_length <- 2.5
    return(details)
  }
  if (race_type == "RL") {
    details <- list(
      ski_length = 2.5,
      ski_laps   = 3,
      num_shoot  = 2,
      shoots     = c("prone", "stand"),
      penalty    = 25,
      relay_spares = 3
    )
    if (gender == "W") details$ski_length <- 2
    return(details)
  }
  
  
  stop("Unknown race_type")
}

