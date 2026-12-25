# Copies the careers of the R version into the new game. The old files are only read.
#   Rscript game/tools/convert_saves.R [old folder] [new folder]     (from the main folder)
# A career that is already in the new folder is left alone.
suppressMessages(source("R/globals.R"))
args <- commandArgs(TRUE)
from <- if (length(args) > 0) args[1] else path.expand("~/BiathlonManager/career_saves")
to   <- if (length(args) > 1) args[2] else path.expand("~/BiathlonManager/game_saves")
deno <- Sys.which("deno")
if (!nzchar(deno)) deno <- "C:/Program Files/RStudio/resources/app/bin/quarto/bin/tools/x86_64/deno.exe"

# Everything as plain lists: tables become a list of rows, named vectors stay named
plain <- function(x) {
  if (inherits(x, "POSIXct")) return(format(x, "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"))
  if (is.data.frame(x)) { x[] <- lapply(x, \(col) if (is.list(col)) lapply(unname(col), plain) else unname(col)); return(x) }
  if (is.list(x)) return(lapply(x, plain))
  if (is.atomic(x) && !is.null(names(x))) return(as.list(x))
  x
}
# What the R version does when it opens a career
opened <- function(st) {
  st <- ensure_rivals(st)
  ensure_goals(ensure_team(reopen_preseason(ensure_peaks(ensure_calendar_in_state(st)))))
}

dir.create(to, recursive = TRUE, showWarnings = FALSE)
raw <- tempfile("saves"); dir.create(raw)
for (file in list.files(from, "\\.rds$", full.names = TRUE)) {
  name <- tools::file_path_sans_ext(basename(file))
  if (file.exists(file.path(to, paste0(name, ".json")))) { cat(name, ": already there\n", sep = ""); next }
  tryCatch({
    st <- readRDS(file)
    if (!nzchar(st$roster$nation %||% "")) { cat(name, ": has no nation yet, skipped\n", sep = ""); next }
    st <- suppressWarnings(opened(st))
    st$meta$save_name <- name
    writeLines(jsonlite::toJSON(plain(st), dataframe = "rows", digits = NA, na = "null", null = "null", auto_unbox = TRUE), file.path(raw, paste0(name, ".json")), useBytes = TRUE)
  }, error = function(e) cat(name, ": could not be read (", conditionMessage(e), ")\n", sep = ""))
}
if (length(list.files(raw))) system2(deno, shQuote(c("run", "-A", "--config", "game/deno.json", "game/tools/convert_saves.ts", raw, to)))
unlink(raw, recursive = TRUE)
