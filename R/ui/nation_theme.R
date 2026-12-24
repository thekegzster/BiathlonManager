# Career mode in the colours of the player's nation. `main` fills the HQ header and
# buttons, `accent` marks the player's own team in text, and `flag` is a thin stripe.
# Accents stay clear of plain red, green and yellow, which mean something in the game.

NATION_COLORS <- tribble(
  ~nation, ~main,     ~accent,   ~flag,
  "ARG",   "#2b74ad", "#93ccf2", c("#74acdf", "#ffffff", "#74acdf"),
  "AUS",   "#1b3a8c", "#9ab4fa", c("#012169", "#ffffff", "#e4002b"),
  "AUT",   "#c0202e", "#ffbab4", c("#ed2939", "#ffffff", "#ed2939"),
  "BEL",   "#a81f29", "#ffcf9e", c("#3a3a3a", "#fae042", "#ed2939"),
  "BIH",   "#1f3f9c", "#a1b9fb", c("#002f6c", "#fecb00"),
  "BRA",   "#0b7a3b", "#9cc3ff", c("#009739", "#fedd00", "#002776"),
  "BRT",   "#4a4f57", "#dfe5ec", c("#3a3a3a", "#ffffff"),
  "BUL",   "#0a7d5a", "#b5e3d2", c("#ffffff", "#00966e", "#d62612"),
  "CAN",   "#c0202e", "#ffbab4", c("#d80621", "#ffffff", "#d80621"),
  "CHI",   "#1c4aa0", "#a1bffc", c("#0039a6", "#ffffff", "#d52b1e"),
  "CHN",   "#bd181d", "#ffcaa8", c("#ee1c25", "#ffff00"),
  "CRO",   "#bd2230", "#adc7ff", c("#e2001a", "#ffffff", "#171796"),
  "CZE",   "#1c4f96", "#9fc6f5", c("#ffffff", "#d7141a", "#11457e"),
  "DEN",   "#b81e34", "#ffbac2", c("#c8102e", "#ffffff", "#c8102e"),
  "ESP",   "#ae1f29", "#ffd0a6", c("#aa151b", "#f1bf00", "#aa151b"),
  "EST",   "#1c6cb6", "#94cdfd", c("#0072ce", "#3a3a3a", "#ffffff"),
  "FIN",   "#1d4fa3", "#a9c8fc", c("#ffffff", "#003580", "#ffffff"),
  "FRA",   "#1f3f9e", "#a2b9fb", c("#0055a4", "#ffffff", "#ef4135"),
  "GBR",   "#1d3475", "#a8baee", c("#012169", "#ffffff", "#c8102e"),
  "GER",   "#a61c28", "#ffd9a8", c("#3a3a3a", "#dd0000", "#ffce00"),
  "GRE",   "#1c5fa8", "#9bc7f5", c("#0d5eaf", "#ffffff", "#0d5eaf"),
  "GRL",   "#bb2038", "#ffbcc5", c("#ffffff", "#c8102e"),
  "ITA",   "#0d7a48", "#aadfc3", c("#008c45", "#ffffff", "#cd212a"),
  "JPN",   "#bb1a38", "#ffc3cc", c("#ffffff", "#bc002d", "#ffffff"),
  "KAZ",   "#0b7f96", "#96e0ec", c("#00afca", "#fec50c", "#00afca"),
  "KOR",   "#1d4b9e", "#a8c2f7", c("#cd2e3a", "#ffffff", "#0047a0"),
  "LAT",   "#8f2436", "#f2b8c1", c("#9e3039", "#ffffff", "#9e3039"),
  "LTU",   "#0b6b45", "#acdac5", c("#fdb913", "#006a44", "#c1272d"),
  "MAR",   "#b3232c", "#ffbcb3", c("#c1272d", "#006233", "#c1272d"),
  "MDA",   "#1f4fa8", "#a6c0ff", c("#0046ae", "#ffd200", "#cc092f"),
  "MEX",   "#0b6b4a", "#abdcc7", c("#006847", "#ffffff", "#ce1126"),
  "MGL",   "#1f5aa8", "#a3c5f7", c("#c4272f", "#015197", "#c4272f"),
  "MKD",   "#bd1e27", "#ffd0a6", c("#d20000", "#ffe600", "#d20000"),
  "NED",   "#bd4b12", "#ffc4a0", c("#ae1c28", "#ffffff", "#21468b"),
  "NOR",   "#b01e33", "#adc6ff", c("#ba0c2f", "#ffffff", "#00205b"),
  "POL",   "#ba1d3a", "#ffc0cb", c("#ffffff", "#dc143c"),
  "ROU",   "#1d3f94", "#a6bbf5", c("#002b7f", "#fcd116", "#ce1126"),
  "SLO",   "#1a5bb0", "#a0c9f8", c("#ffffff", "#005da4", "#ed1c24"),
  "SRB",   "#1d4583", "#a8c4ee", c("#c6363c", "#0c4076", "#ffffff"),
  "SUI",   "#ba1f24", "#ffbeb7", c("#d52b1e", "#ffffff", "#d52b1e"),
  "SVK",   "#1a53a0", "#a3c4f6", c("#ffffff", "#0b4ea2", "#ee1c25"),
  "SWE",   "#14609e", "#94cdf5", c("#006aa7", "#fecc00", "#006aa7"),
  "THA",   "#2b3a83", "#b4bcf0", c("#a51931", "#ffffff", "#2d2a4a"),
  "UKR",   "#1560b5", "#94c6ff", c("#0057b7", "#ffd700"),
  "USA",   "#26408f", "#a9bbf5", c("#b22234", "#ffffff", "#3c3b6e"),
  "UZB",   "#0b7a98", "#94dcef", c("#0099b5", "#ffffff", "#1eb53a")
)

# `share` of colour `a` in `b`
mix_colors <- function(a, b, share) {
  m <- col2rgb(a) * share + col2rgb(b) * (1 - share)
  rgb(m[1], m[2], m[3], maxColorValue = 255)
}

# CSS variables for a nation; NULL keeps the usual look
nation_theme <- function(nation) {
  row <- NATION_COLORS[NATION_COLORS$nation == nation, ]
  if (nrow(row) == 0) return(NULL)
  tint  <- \(base, share) mix_colors(row$main, base, share)
  flag  <- row$flag[[1]]
  edges <- round(100 * seq(0, 1, length.out = length(flag) + 1), 1)
  list(
    "--accent"        = row$accent,
    "--accent-dark"   = row$main,
    "--nation"        = tint("#0b0f18", 0.62),
    "--nation-stripe" = paste0("linear-gradient(90deg, ", paste0(flag, " ", head(edges, -1), "% ", edges[-1], "%", collapse = ", "), ")"),
    # The dark surfaces take on a hint of it
    "--bg-darkest"    = tint("#07090d", 0.03),
    "--bg-dark"       = tint("#0d1017", 0.06),
    "--bg-card"       = tint("#11151d", 0.07),
    "--bg-panel"      = tint("#161a23", 0.09),
    "--bg-hover"      = tint("#1c212b", 0.13),
    "--bg-active"     = tint("#1c212b", 0.26),
    "--border"        = tint("#2a303b", 0.12),
    "--border-light"  = tint("#3a414e", 0.14)
  )
}
