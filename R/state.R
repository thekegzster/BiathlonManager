#R/state.R
deriveState <- function(field_events, sim_time){
  last_completed <- field_events |>
    filter(checkpoint_type %in% c("LAP","SHOOT"), t_end <= sim_time) |>
    group_by(fullName) |>
    slice_max(order_by = checkpoint_index, n = 1, with_ties = FALSE) |>
    ungroup()
  
  all_athletes <- field_events |> distinct(fullName, nation, gender, start_offset)
  
  state <- all_athletes |>
    left_join(
      last_completed |> select(fullName, checkpoint_index, checkpoint_label, t_end, is_finish),
      by = "fullName"
    ) |>
    mutate(
      checkpoint_index = tidyr::replace_na(checkpoint_index, 0),
      checkpoint_label = tidyr::replace_na(checkpoint_label, "No checkpoint"),
      time_so_far = dplyr::coalesce(t_end - start_offset, 0),
      status = case_when(
        sim_time < start_offset ~ "Not started",
        !is.na(is_finish) & is_finish ~ "Finished",
        TRUE ~ "On course"
      )
    )
  
  finishers <- field_events |>
    group_by(fullName) |>
    summarise(finish_time = max(t_end), .groups = "drop")
  
  left_join(state, finishers, by = "fullName")
}
