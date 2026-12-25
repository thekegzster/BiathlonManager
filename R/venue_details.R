# Venues and their effect on ski speed and shooting accuracy.

venue_details <- data.frame(
  venue_id = c(
    "OST", "HOC", "LGB", "OBE", "RUH", "NMS", "ANT", "OSL", "KON", "POK",
    "LEN", "OTE", "CAN", "SOL", "LKP", "BEI", "PYE", "MART", "RIDN",
    "MAD", "SJU", "PRE", "IDR", "ARB", "BRZO", "OBR", "GOM", "JAK", "IMA"
  ),
  name = c(
    "Östersund", "Hochfilzen", "Annecy–Le Grand-Bornand", "Oberhof", "Ruhpolding",
    "Nové Město na Moravě", "Antholz–Anterselva", "Oslo Holmenkollen", "Kontiolahti",
    "Pokljuka", "Lenzerheide", "Otepää", "Canmore", "Soldier Hollow", "Lake Placid",
    "Beijing", "Pyeongchang", "Val Martello", "Ridnaun–Val Ridanna", "Madona", 
    "Sjusjøen", "Presque Isle", "Idre Fjäll", "Arber", "Brezno-Osrblie",
    "Obertilliach", "Goms", "Jakuszyce", "Imatra"
  ),
  country = c(
    "SWE","AUT","FRA","GER","GER","CZE","ITA","NOR","FIN","SLO",
    "SUI","EST","CAN", "USA","USA", "CHN","KOR", "ITA","ITA",
    "LAT","NOR","USA","SWE","GER", "SVK", "AUT", "SUI", "POL", "FIN"
  ),
  ski_speed_mult = c(
    1.00, 0.995, 1.005, 0.990, 1.010, 1.005, 0.985, 1.000, 1.005, 0.990,
    0.995, 0.995, 0.985, 0.995, 0.990, 0.990, 0.990, 0.990, 0.995, 0.990,
    1.005, 0.995, 0.985, 0.990, 0.990, .995, 1.005, .990, 1.010
  ),
  shoot_acc_mult = c(
    1.005, 1.000, 0.995, 0.985, 1.005, 0.995, 0.990, 1.000, 1.000, 0.990,
    0.995, 0.990, 0.995, 0.990, 1.000, 0.995, 0.990, 0.990, 0.995, 0.995,
    1.000, 1.000, 1.005, 0.990, 1.005, 1.005, 1.000, .995, .995
  ),
  level = c(
    "WRL", "WRL", "WRL", "WRL", "WRL", "WRL", "WRL", "WRL", "WRL", "WRL",
    "IBU", "IBU", "IBU", "IBU", "IBU", "IBU", "IBU", "IBU", "IBU",
    "IBU", "IBU", "IBU", "IBU", "IBU", "IBU", "IBU", "IBU", "IBU", "IBU"
  ),
  lat = c(63.18, 47.47, 45.94, 50.70, 47.72, 49.58, 46.89, 59.96, 62.79, 46.33, 46.73, 58.06, 51.09, 40.48, 44.22,
          40.91, 37.66, 46.53, 46.91, 56.85, 61.16, 46.68, 61.89, 49.10, 48.76, 46.72, 46.50, 50.82, 61.20),
  lon = c(14.66, 12.62, 6.43, 10.73, 12.65, 16.05, 12.17, 10.67, 29.83, 13.95, 9.56, 26.46, -115.39, -111.49, -73.92,
          115.47, 128.68, 10.78, 11.28, 26.22, 10.45, -68.01, 12.84, 13.20, 19.53, 12.49, 8.29, 15.43, 28.80),
  stringsAsFactors = FALSE
)

# The lap of every venue as a drawing: 700 by 230, starting at the finish line and ending
# with the straight of the range
COURSES <- read.csv("data/courses.csv")
course_path <- function(venue_id) c(COURSES$path[COURSES$venue_id == (venue_id %||% "")], COURSES$path[1])[1]

venue_info <- function(venue_id) {
  id <- as.character(venue_id %||% "")
  v  <- venue_details[venue_details$venue_id == id, , drop = FALSE]
  if (nrow(v) == 0) return(list(name = id, country = ""))
  list(name = v$name[1], country = v$country[1])
}

apply_venue_to_field <- function(df, venue_id) {
  vd <- venue_details[venue_details$venue_id == (venue_id %||% ""), , drop = FALSE]
  if (nrow(vd) == 0) return(df)

  df$skiSpeedKPH <- df$skiSpeedKPH * vd$ski_speed_mult[1]
  df$prone       <- pmin(1, pmax(0, df$prone * vd$shoot_acc_mult[1]))
  df$stand       <- pmin(1, pmax(0, df$stand * vd$shoot_acc_mult[1]))
  df
}
