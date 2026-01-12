# R/venue_details.R

#---------------------------------------------------------------------------
# 1) Venue table
# ------------------------------------------------------------------------------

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
  stringsAsFactors = FALSE
)

rownames(venue_details) <- venue_details$venue_id

# ------------------------------------------------------------------------------
# 2) Helpers
# ------------------------------------------------------------------------------

get_venue_details <- function(venue_id) {
  if (is.null(venue_id) || is.na(venue_id) || venue_id == "") return(NULL)
  if (!venue_id %in% venue_details$venue_id) return(NULL)
  venue_details[venue_details$venue_id == venue_id, , drop = FALSE]
}

apply_venue_to_field <- function(df, venue_id) {
  vd <- get_venue_details(venue_id)
  if (is.null(vd) || nrow(vd) == 0) return(df)
  
  ski_mult   <- vd$ski_speed_mult[1]
  shoot_mult <- vd$shoot_acc_mult[1]
  
  df[["skiSpeedKPH"]] <- df[["skiSpeedKPH"]] * ski_mult
  df[["prone"]] <- pmin(1, pmax(0, df[["prone"]] * shoot_mult))
  df[["stand"]] <- pmin(1, pmax(0, df[["stand"]] * shoot_mult))
  
  df
}

# ------------------------------------------------------------------------------
# 3) Suggested UI convenience
# ------------------------------------------------------------------------------

list_venues <- function() {
  venue_details[, c("venue_id", "name", "country", "ski_speed_mult", "shoot_acc_mult")]
}


